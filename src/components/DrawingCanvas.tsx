import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChartCoordinateApi } from '../chart/CustomChartCanvas';
import {
  PRICE_AXIS_WIDTH,
  TIME_AXIS_HEIGHT,
  findNearestCandleIndex,
} from '../chart/chartMath';
import {
  DEFAULT_FIB_LEVELS,
  type DrawingItem,
  type DrawingPoint,
  type DrawingToolType,
  type ToolStylePreset,
} from '../types/drawings';
import {
  INSTRUMENTS,
  TIMEFRAMES,
  type CandleBar,
  type InstrumentId,
  type InstrumentSpec,
  type TimeframeId,
} from '../types/forex';
import { cloneToolStyle, snapScreenPointToAngle } from '../utils/drawingUtils';
import {
  resolveCtrlMagnetMode,
  type ChartType,
  type MagnetMode,
} from '../types/settings';

interface DrawingCanvasProps {
  chartApi: ChartCoordinateApi | null;
  instrument: InstrumentId;
  timeframe: TimeframeId;
  candles: CandleBar[];
  theme: 'dark' | 'light';
  activeTool: DrawingToolType;
  selectedId: string | null;
  selectedIds?: string[];
  onSelectDrawing: (id: string | null) => void;
  onSelectDrawings?: (ids: string[]) => void;
  onAddDrawing: (item: DrawingItem) => void;
  onDeleteDrawing: (id: string) => void;
  onDeleteDrawings?: (ids: string[]) => void;
  onCancelTool: () => void;
  color: string;
  lineWidth: number;
  toolStyle?: ToolStylePreset;
  magnetEnabled: boolean;
  magnetMode?: MagnetMode;
  baseMagnetMode?: MagnetMode;
  drawingsLocked: boolean;
  chartType?: ChartType;
  chartBgColor?: string;
}

const ANGLE_SNAP_TOOLS = new Set<DrawingToolType>([
  'trendline',
  'arrow',
  'ray',
  'info_line',
  'trend_angle',
  'extended',
  'path',
  'measure',
]);

export function DrawingCanvas({
  chartApi,
  instrument,
  timeframe,
  candles,
  theme,
  chartBgColor,
  activeTool,
  selectedId,
  selectedIds = [],
  onSelectDrawing,
  onSelectDrawings,
  onAddDrawing,
  onDeleteDrawing,
  onDeleteDrawings,
  onCancelTool,
  color,
  lineWidth,
  toolStyle,
  magnetEnabled,
  magnetMode,
  baseMagnetMode,
  drawingsLocked,
  chartType = 'candles',
}: DrawingCanvasProps) {
  const effectiveMagnetMode: MagnetMode =
    magnetMode ?? (magnetEnabled ? 'weak' : 'off');
  const effectiveBaseMagnetMode: MagnetMode =
    baseMagnetMode ?? effectiveMagnetMode;
  const resolvedStyle = useMemo<ToolStylePreset>(
    () => toolStyle ?? { color, lineWidth },
    [toolStyle, color, lineWidth]
  );
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [draftPoints, setDraftPoints] = useState<DrawingPoint[]>([]);
  const [mouseScreen, setMouseScreen] = useState<{ x: number; y: number } | null>(null);
  const [mouseChart, setMouseChart] = useState<DrawingPoint | null>(null);
  const [brushPoints, setBrushPoints] = useState<DrawingPoint[] | null>(null);
  const [measureBox, setMeasureBox] = useState<{
    p1: DrawingPoint;
    p2: DrawingPoint;
    locked: boolean;
  } | null>(null);
  const [textPrompt, setTextPrompt] = useState<{
    mode: 'text' | 'callout';
    x: number;
    y: number;
    points: DrawingPoint[];
  } | null>(null);
  const [textContent, setTextContent] = useState('');
  const [, setRenderTick] = useState(0);
  const moveRafRef = useRef<number | null>(null);
  const pendingMoveRef = useRef<{
    clientX: number;
    clientY: number;
    shiftKey: boolean;
  } | null>(null);
  const lastPointerRef = useRef<{
    clientX: number;
    clientY: number;
    shiftKey: boolean;
  } | null>(null);

  const spec: InstrumentSpec = INSTRUMENTS[instrument];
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

  const resolveStrokeColor = useCallback(
    (rawColor: string) => {
      if (theme === 'light' && rawColor.toUpperCase() === '#E6ECF5') {
        return '#0F172A';
      }
      return rawColor;
    },
    [theme]
  );

  // Clear in-progress state when tool changes
  useEffect(() => {
    setDraftPoints([]);
    setBrushPoints(null);
    if (activeTool !== 'measure') {
      setMeasureBox(null);
    }
    setTextPrompt(null);
  }, [activeTool, instrument, timeframe]);

  const needsViewportSyncRef = useRef(false);
  needsViewportSyncRef.current =
    draftPoints.length > 0 ||
    brushPoints !== null ||
    measureBox !== null ||
    textPrompt !== null;

  useEffect(() => {
    if (!chartApi) return;
    const bump = () => {
      if (needsViewportSyncRef.current) {
        setRenderTick((t) => t + 1);
      }
    };
    const unsub = chartApi.subscribeViewportChange(bump);
    const el = containerRef.current;
    let observer: ResizeObserver | null = null;
    if (el) {
      observer = new ResizeObserver(bump);
      observer.observe(el);
    }
    return () => {
      unsub();
      observer?.disconnect();
    };
  }, [chartApi]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !chartApi || activeTool === 'cursor') return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      chartApi.zoomAtClientPos(e.clientX, e.clientY, e.deltaX, e.deltaY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [chartApi, activeTool]);

  useEffect(() => {
    return () => {
      if (moveRafRef.current !== null) {
        window.cancelAnimationFrame(moveRafRef.current);
      }
    };
  }, []);

  const chartToScreen = useCallback(
    (point: DrawingPoint): { x: number; y: number } | null => {
      if (!chartApi) return null;
      const x = chartApi.timeToCoordinate(point.time);
      const y = chartApi.priceToCoordinate(point.price);
      if (x === null || y === null) return null;
      return { x, y };
    },
    [chartApi]
  );

  const screenToChart = useCallback(
    (
      clientX: number,
      clientY: number,
      mode: MagnetMode = 'off',
      shiftAnchor?: DrawingPoint | null
    ): { point: DrawingPoint; x: number; y: number } | null => {
      if (!chartApi || !containerRef.current) return null;
      const rect = containerRef.current.getBoundingClientRect();
      let x = clientX - rect.left;
      let y = clientY - rect.top;

      if (shiftAnchor) {
        const anchorPx = chartToScreen(shiftAnchor);
        if (anchorPx) {
          const snapped = snapScreenPointToAngle(anchorPx.x, anchorPx.y, x, y);
          x = snapped.x;
          y = snapped.y;
        }
      }

      const time = chartApi.coordinateToTime(x);
      const price = chartApi.coordinateToPrice(y);
      if (time === null || price === null) return null;

      let finalTime = time;
      let finalPrice = price;

      if (mode !== 'off' && !shiftAnchor && orderedCandles.length > 0) {
        const idx = findNearestCandleIndex(orderedCandles, time);
        const bar = orderedCandles[idx];
        const barX = chartApi.timeToCoordinate(bar.time);
        const isStrong = mode === 'strong';
        if (isStrong || (barX !== null && Math.abs(barX - x) < 28)) {
          const candidates =
            chartType === 'line' ? [bar.close] : [bar.open, bar.high, bar.low, bar.close];
          let bestPrice = finalPrice;
          let bestDist = isStrong ? Number.POSITIVE_INFINITY : 24;
          let snapped = false;
          for (const cand of candidates) {
            const cy = chartApi.priceToCoordinate(cand);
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
            finalPrice = bestPrice;
            finalTime = bar.time;
          }
        }
      }

      return { point: { time: finalTime, price: finalPrice }, x, y };
    },
    [chartApi, chartToScreen, chartType, orderedCandles]
  );

  const commitPathDraft = useCallback(
    (pts: DrawingPoint[]) => {
      if (pts.length >= 2) {
        onAddDrawing({
          id: `drawing_${Date.now()}`,
          type: 'path',
          points: pts,
          ...cloneToolStyle(resolvedStyle),
        });
      }
      setDraftPoints([]);
    },
    [resolvedStyle, onAddDrawing]
  );

  // Global mouse move/up for freehand brush drawing
  useEffect(() => {
    if (!brushPoints) return;

    const handleMove = (e: MouseEvent) => {
      const moveMode = resolveCtrlMagnetMode(
        effectiveBaseMagnetMode,
        e.ctrlKey || e.metaKey
      );
      const coords = screenToChart(e.clientX, e.clientY, moveMode);
      if (!coords) return;

      setBrushPoints((prev) => {
        if (!prev) return null;
        const last = prev[prev.length - 1];
        const lastPx = last ? chartToScreen(last) : null;
        if (lastPx && Math.hypot(coords.x - lastPx.x, coords.y - lastPx.y) < 4) {
          return prev;
        }
        return [...prev, coords.point];
      });
    };

    const handleUp = () => {
      if (brushPoints && brushPoints.length > 1) {
        onAddDrawing({
          id: `drawing_${Date.now()}`,
          type: 'brush',
          points: brushPoints,
          ...cloneToolStyle(resolvedStyle),
        });
      }
      setBrushPoints(null);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [
    brushPoints,
    screenToChart,
    chartToScreen,
    effectiveBaseMagnetMode,
    onAddDrawing,
    resolvedStyle,
  ]);

  // Escape, Enter (finish path), & Delete keyboard handling
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.key === 'Enter' && activeTool === 'path' && draftPoints.length >= 2) {
        e.preventDefault();
        commitPathDraft(draftPoints);
        return;
      }

      if (e.key === 'Escape') {
        if (draftPoints.length > 0 || brushPoints || textPrompt || measureBox) {
          setDraftPoints([]);
          setBrushPoints(null);
          setTextPrompt(null);
          setMeasureBox(null);
        } else if (activeTool !== 'cursor') {
          onCancelTool();
        } else if (onSelectDrawings) {
          onSelectDrawings([]);
        } else {
          onSelectDrawing(null);
        }
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !drawingsLocked) {
        const targetIds = selectedIds.length > 0 ? selectedIds : selectedId ? [selectedId] : [];
        if (targetIds.length > 0) {
          if (onDeleteDrawings) {
            onDeleteDrawings(targetIds);
          } else if (selectedId) {
            onDeleteDrawing(selectedId);
            onSelectDrawing(null);
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTool,
    selectedId,
    selectedIds,
    drawingsLocked,
    draftPoints,
    brushPoints,
    textPrompt,
    measureBox,
    commitPathDraft,
    onCancelTool,
    onDeleteDrawing,
    onDeleteDrawings,
    onSelectDrawing,
    onSelectDrawings,
  ]);

  const handleCanvasContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    if (activeTool === 'cursor') return;
    e.preventDefault();
    e.stopPropagation();
    setDraftPoints([]);
    setBrushPoints(null);
    setTextPrompt(null);
    setMeasureBox(null);
    chartApi?.updateCrosshair(0, 0, false);
    onCancelTool();
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button === 2 && activeTool !== 'cursor') {
      e.preventDefault();
      return;
    }
    if (e.button !== 0 || activeTool === 'cursor') return;
    if (textPrompt) return;

    if (activeTool === 'eraser') {
      const hit = chartApi?.hitTestDrawingAtClient(e.clientX, e.clientY);
      if (hit && !hit.locked && !drawingsLocked) {
        onDeleteDrawing(hit.id);
        if (selectedId === hit.id) onSelectDrawing(null);
      }
      return;
    }

    const shiftAnchor =
      e.shiftKey && ANGLE_SNAP_TOOLS.has(activeTool)
        ? activeTool === 'measure' && measureBox && !measureBox.locked
          ? measureBox.p1
          : draftPoints.length > 0
          ? draftPoints[draftPoints.length - 1]
          : null
        : null;

    const eventMagnetMode = resolveCtrlMagnetMode(
      effectiveBaseMagnetMode,
      e.ctrlKey || e.metaKey
    );
    const coords = screenToChart(e.clientX, e.clientY, eventMagnetMode, shiftAnchor);
    if (!coords) return;

    if (
      activeTool === 'horizontal' ||
      activeTool === 'horizontal_ray' ||
      activeTool === 'vertical' ||
      activeTool === 'crossline'
    ) {
      onAddDrawing({
        id: `drawing_${Date.now()}`,
        type: activeTool,
        points: [coords.point],
        ...cloneToolStyle(resolvedStyle),
      });
      return;
    }

    if (activeTool === 'text') {
      setTextPrompt({ mode: 'text', x: coords.x, y: coords.y, points: [coords.point] });
      setTextContent('');
      return;
    }

    if (activeTool === 'callout') {
      if (draftPoints.length === 0) {
        setDraftPoints([coords.point]);
        setMouseScreen({ x: coords.x, y: coords.y });
        setMouseChart(coords.point);
      } else {
        setTextPrompt({
          mode: 'callout',
          x: coords.x,
          y: coords.y,
          points: [draftPoints[0], coords.point],
        });
        setTextContent('');
        setDraftPoints([]);
      }
      return;
    }

    if (activeTool === 'brush') {
      setBrushPoints([coords.point]);
      return;
    }

    if (activeTool === 'measure') {
      if (!measureBox || measureBox.locked) {
        setMeasureBox({ p1: coords.point, p2: coords.point, locked: false });
      } else {
        setMeasureBox({ p1: measureBox.p1, p2: coords.point, locked: true });
      }
      return;
    }

    if (activeTool === 'long' || activeTool === 'short') {
      const entry = coords.point;
      const plotW = containerRef.current
        ? Math.max(320, containerRef.current.clientWidth - PRICE_AXIS_WIDTH)
        : 900;
      const plotH = containerRef.current
        ? Math.max(260, containerRef.current.clientHeight - TIME_AXIS_HEIGHT)
        : 520;
      const defaultWidthPx = Math.max(220, Math.min(340, Math.round(plotW * 0.24)));
      const slPx = Math.max(68, Math.min(120, Math.round(plotH * 0.14)));
      const tpPx = Math.max(136, Math.min(240, Math.round(plotH * 0.28)));

      const rightTimeFromPx = chartApi?.coordinateToTime(coords.x + defaultWidthPx);
      const rightTime =
        rightTimeFromPx !== null && rightTimeFromPx !== undefined && rightTimeFromPx > entry.time
          ? rightTimeFromPx
          : entry.time + tfSeconds * 36;

      const fallbackOffset = Math.max(spec.minMove * 100, entry.price * 0.0025);
      const rawTpPrice = chartApi?.coordinateToPrice(
        activeTool === 'long' ? coords.y - tpPx : coords.y + tpPx
      );
      const rawSlPrice = chartApi?.coordinateToPrice(
        activeTool === 'long' ? coords.y + slPx : coords.y - slPx
      );

      const targetPrice =
        rawTpPrice !== null && rawTpPrice !== undefined
          ? activeTool === 'long'
            ? Math.max(entry.price + spec.minMove * 5, rawTpPrice)
            : Math.min(entry.price - spec.minMove * 5, rawTpPrice)
          : activeTool === 'long'
            ? entry.price + fallbackOffset * 2
            : entry.price - fallbackOffset * 2;

      const stopPrice =
        rawSlPrice !== null && rawSlPrice !== undefined
          ? activeTool === 'long'
            ? Math.min(entry.price - spec.minMove * 5, rawSlPrice)
            : Math.max(entry.price + spec.minMove * 5, rawSlPrice)
          : activeTool === 'long'
            ? entry.price - fallbackOffset
            : entry.price + fallbackOffset;

      onAddDrawing({
        id: `drawing_${Date.now()}`,
        type: activeTool,
        points: [
          entry,
          { time: rightTime, price: targetPrice },
          { time: rightTime, price: stopPrice },
        ],
        ...cloneToolStyle(resolvedStyle),
      });
      return;
    }

    if (activeTool === 'path') {
      setDraftPoints((prev) => [...prev, coords.point]);
      setMouseScreen({ x: coords.x, y: coords.y });
      setMouseChart(coords.point);
      return;
    }

    // Two-point tools: trendline, arrow, ray, extended, rectangle, fib
    if (draftPoints.length === 0) {
      setDraftPoints([coords.point]);
      setMouseScreen({ x: coords.x, y: coords.y });
      setMouseChart(coords.point);
    } else {
      const p1 = draftPoints[0];
      onAddDrawing({
        id: `drawing_${Date.now()}`,
        type: activeTool,
        points: [p1, coords.point],
        ...cloneToolStyle(resolvedStyle),
      });
      setDraftPoints([]);
    }
  };

  const handleCanvasDoubleClick = () => {
    if (activeTool !== 'path' || draftPoints.length < 2) return;
    // Remove duplicate trailing point triggered by the second click of dblclick
    const cleaned = [...draftPoints];
    if (cleaned.length >= 3) {
      const a = chartToScreen(cleaned[cleaned.length - 1]);
      const b = chartToScreen(cleaned[cleaned.length - 2]);
      if (a && b && Math.hypot(a.x - b.x, a.y - b.y) < 5) {
        cleaned.pop();
      }
    }
    commitPathDraft(cleaned);
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (activeTool === 'cursor') return;
    chartApi?.updateCrosshair(e.clientX, e.clientY, true);

    lastPointerRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      shiftKey: e.shiftKey,
    };

    const eventMagnetMode = resolveCtrlMagnetMode(
      effectiveBaseMagnetMode,
      e.ctrlKey || e.metaKey
    );
    const needsPreview =
      draftPoints.length > 0 ||
      (activeTool === 'measure' && measureBox !== null && !measureBox.locked) ||
      eventMagnetMode !== 'off';
    if (!needsPreview) return;

    pendingMoveRef.current = lastPointerRef.current;
    if (moveRafRef.current !== null) return;
    moveRafRef.current = window.requestAnimationFrame(() => {
      moveRafRef.current = null;
      const pos = pendingMoveRef.current;
      if (!pos) return;
      const shiftAnchor =
        pos.shiftKey && ANGLE_SNAP_TOOLS.has(activeTool)
          ? activeTool === 'measure' && measureBox && !measureBox.locked
            ? measureBox.p1
            : draftPoints.length > 0
            ? draftPoints[draftPoints.length - 1]
            : null
          : null;

      const coords = screenToChart(pos.clientX, pos.clientY, eventMagnetMode, shiftAnchor);
      if (!coords) return;
      setMouseScreen({ x: coords.x, y: coords.y });
      setMouseChart(coords.point);

      if (activeTool === 'measure') {
        setMeasureBox((prev) =>
          prev && !prev.locked ? { p1: prev.p1, p2: coords.point, locked: false } : prev
        );
      }
    });
  };

  // Re-evaluate magnet snap indicator immediately when Ctrl toggles magnetMode
  useEffect(() => {
    if (activeTool === 'cursor' || !lastPointerRef.current) return;
    const pos = lastPointerRef.current;
    const shiftAnchor =
      pos.shiftKey && ANGLE_SNAP_TOOLS.has(activeTool)
        ? activeTool === 'measure' && measureBox && !measureBox.locked
          ? measureBox.p1
          : draftPoints.length > 0
          ? draftPoints[draftPoints.length - 1]
          : null
        : null;
    const coords = screenToChart(pos.clientX, pos.clientY, effectiveMagnetMode, shiftAnchor);
    if (!coords) return;
    setMouseScreen({ x: coords.x, y: coords.y });
    setMouseChart(coords.point);
  }, [effectiveMagnetMode, activeTool, draftPoints, measureBox, screenToChart]);

  const handleCanvasMouseLeave = () => {
    lastPointerRef.current = null;
    if (activeTool !== 'cursor') {
      chartApi?.updateCrosshair(0, 0, false);
    }
  };

  const handleSaveText = () => {
    if (!textPrompt || !textContent.trim()) {
      setTextPrompt(null);
      return;
    }
    const style = cloneToolStyle(resolvedStyle);
    onAddDrawing({
      id: `drawing_${Date.now()}`,
      type: textPrompt.mode,
      points: textPrompt.points,
      ...style,
      text: textContent.trim(),
      showBackground:
        style.showBackground !== undefined
          ? style.showBackground
          : textPrompt.mode === 'callout',
    });
    setTextPrompt(null);
    setTextContent('');
  };

  const renderArrowHead = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    strokeColor: string,
    width: number
  ) => {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const len = 8 + width * 1.5;
    const a1 = angle - Math.PI / 6;
    const a2 = angle + Math.PI / 6;
    const px1 = x2 - len * Math.cos(a1);
    const py1 = y2 - len * Math.sin(a1);
    const px2 = x2 - len * Math.cos(a2);
    const py2 = y2 - len * Math.sin(a2);
    return (
      <polyline
        points={`${px1},${py1} ${x2},${y2} ${px2},${py2}`}
        fill="none"
        stroke={strokeColor}
        strokeWidth={width}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  };

  const canvasInteractive = activeTool !== 'cursor';
  const hasSvgContent =
    draftPoints.length > 0 ||
    (brushPoints !== null && brushPoints.length > 1) ||
    measureBox !== null ||
    (effectiveMagnetMode !== 'off' && canvasInteractive && mouseChart !== null);

  return (
    <div
      ref={containerRef}
      onMouseDown={handleCanvasMouseDown}
      onDoubleClick={handleCanvasDoubleClick}
      onContextMenu={handleCanvasContextMenu}
      onMouseMove={handleCanvasMouseMove}
      onMouseLeave={handleCanvasMouseLeave}
      style={{ right: PRICE_AXIS_WIDTH, bottom: TIME_AXIS_HEIGHT }}
      className={`absolute top-0 left-0 z-10 overflow-hidden ${
        canvasInteractive
          ? activeTool === 'eraser'
            ? 'cursor-not-allowed'
            : 'cursor-crosshair'
          : 'pointer-events-none'
      }`}
    >
      {hasSvgContent && (
        <svg className="w-full h-full overflow-hidden">
          {/* Multi-point Path draft */}
          {activeTool === 'path' &&
            draftPoints.length >= 1 &&
            mouseScreen &&
            (() => {
              const screenPts = draftPoints
                .map((p) => chartToScreen(p))
                .filter((p): p is { x: number; y: number } => p !== null);
              if (screenPts.length === 0) return null;
              const draftColor = resolveStrokeColor(resolvedStyle.color);
              const draftWidth = resolvedStyle.lineWidth;
              const draftOpacity = Math.max(0.1, Math.min(1, resolvedStyle.opacity ?? 1));
              const pathDash =
                resolvedStyle.lineStyle === 'dotted'
                  ? '2 3'
                  : resolvedStyle.lineStyle === 'dashed'
                  ? '6 4'
                  : undefined;
              const lastPt = screenPts[screenPts.length - 1];
              return (
                <g opacity={draftOpacity}>
                  {screenPts.length >= 2 && (
                    <polyline
                      points={screenPts.map((p) => `${p.x},${p.y}`).join(' ')}
                      fill="none"
                      stroke={draftColor}
                      strokeWidth={draftWidth}
                      strokeDasharray={pathDash}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  <line
                    x1={lastPt.x}
                    y1={lastPt.y}
                    x2={mouseScreen.x}
                    y2={mouseScreen.y}
                    stroke={draftColor}
                    strokeWidth={draftWidth}
                    strokeDasharray={pathDash}
                    strokeLinecap="round"
                  />
                  {screenPts.map((p, idx) => (
                    <circle
                      key={idx}
                      cx={p.x}
                      cy={p.y}
                      r={4}
                      fill="#0B0E14"
                      stroke={draftColor}
                      strokeWidth={1.75}
                    />
                  ))}
                </g>
              );
            })()}

          {/* In-progress 2-point draft preview */}
          {activeTool !== 'path' &&
            draftPoints.length === 1 &&
            mouseScreen &&
            (() => {
              const p1 = chartToScreen(draftPoints[0]);
              if (!p1) return null;
              const draftColor = resolveStrokeColor(resolvedStyle.color);
              const draftWidth = resolvedStyle.lineWidth;
              const draftOpacity = Math.max(0.1, Math.min(1, resolvedStyle.opacity ?? 1));
              const draftDash =
                resolvedStyle.lineStyle === 'dotted'
                  ? '2 3'
                  : resolvedStyle.lineStyle === 'dashed'
                  ? '6 4'
                  : undefined;

              if (
                activeTool === 'trendline' ||
                activeTool === 'arrow' ||
                activeTool === 'ray' ||
                activeTool === 'info_line' ||
                activeTool === 'trend_angle' ||
                activeTool === 'extended' ||
                activeTool === 'callout'
              ) {
                let startX = p1.x;
                let startY = p1.y;
                let endX = mouseScreen.x;
                let endY = mouseScreen.y;
                const dx = mouseScreen.x - p1.x;
                const dy = mouseScreen.y - p1.y;
                const len = Math.hypot(dx, dy);

                if (len > 0.5) {
                  const ux = dx / len;
                  const uy = dy / len;
                  if (resolvedStyle.extendLeft || activeTool === 'extended') {
                    startX = p1.x - ux * 3000;
                    startY = p1.y - uy * 3000;
                  }
                  if (resolvedStyle.extendRight || activeTool === 'ray' || activeTool === 'extended') {
                    endX = p1.x + ux * 3000;
                    endY = p1.y + uy * 3000;
                  }
                }
                const angleDeg = ((-Math.atan2(dy, dx) * 180) / Math.PI).toFixed(1);
                return (
                  <g opacity={draftOpacity}>
                    <line
                      x1={startX}
                      y1={startY}
                      x2={endX}
                      y2={endY}
                      stroke={draftColor}
                      strokeWidth={draftWidth}
                      strokeDasharray={draftDash}
                    />
                    {activeTool === 'trend_angle' && len > 6 && (
                      <>
                        <line
                          x1={p1.x}
                          y1={p1.y}
                          x2={p1.x + Math.max(36, Math.min(72, len * 0.45))}
                          y2={p1.y}
                          stroke={draftColor}
                          strokeWidth={1}
                          strokeDasharray="3 3"
                        />
                        <text
                          x={p1.x + 28}
                          y={p1.y + (dy < 0 ? -12 : 16)}
                          fill={draftColor}
                          fontSize="10"
                          fontWeight="600"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {Number(angleDeg) > 0 ? '+' : ''}
                          {angleDeg}°
                        </text>
                      </>
                    )}
                    {activeTool === 'arrow' &&
                      renderArrowHead(
                        p1.x,
                        p1.y,
                        mouseScreen.x,
                        mouseScreen.y,
                        draftColor,
                        draftWidth
                      )}
                  </g>
                );
              }

              if (activeTool === 'rectangle') {
                const rx = Math.min(p1.x, mouseScreen.x);
                const ry = Math.min(p1.y, mouseScreen.y);
                const rw = Math.abs(mouseScreen.x - p1.x);
                const rh = Math.abs(mouseScreen.y - p1.y);
                const fillOp = (resolvedStyle.fillOpacity ?? 0.14) * draftOpacity;
                return (
                  <g>
                    <rect
                      x={rx}
                      y={ry}
                      width={rw}
                      height={rh}
                      fill={draftColor}
                      fillOpacity={fillOp}
                      stroke={draftColor}
                      strokeOpacity={draftOpacity}
                      strokeWidth={draftWidth}
                      strokeDasharray={draftDash}
                    />
                    {resolvedStyle.showMidline && (
                      <line
                        x1={rx}
                        y1={ry + rh / 2}
                        x2={rx + rw}
                        y2={ry + rh / 2}
                        stroke={draftColor}
                        strokeOpacity={draftOpacity}
                        strokeWidth={Math.max(1, draftWidth * 0.75)}
                        strokeDasharray="4 4"
                      />
                    )}
                  </g>
                );
              }

              if (activeTool === 'fib') {
                const plotW = containerRef.current?.clientWidth ?? 1200;
                const x1 = resolvedStyle.extendLeft ? 0 : Math.min(p1.x, mouseScreen.x);
                const x2 = resolvedStyle.extendRight
                  ? plotW
                  : Math.max(p1.x, mouseScreen.x, x1 + 36);
                const fibReverse = Boolean(resolvedStyle.fibReverse);
                const zeroY = fibReverse ? p1.y : mouseScreen.y;
                const oneY = fibReverse ? mouseScreen.y : p1.y;
                const dy = oneY - zeroY;
                const p1Price = draftPoints[0].price;
                const p2Price = mouseChart?.price ?? p1Price;
                const zeroPrice = fibReverse ? p1Price : p2Price;
                const onePrice = fibReverse ? p2Price : p1Price;
                const dp = onePrice - zeroPrice;
                const levels = (resolvedStyle.fibLevels ?? DEFAULT_FIB_LEVELS).filter(
                  (l) => l.enabled
                );

                const showPrices = resolvedStyle.fibShowPrices !== false;
                const showLevels = resolvedStyle.fibShowLevels !== false;
                const levelsMode = resolvedStyle.fibLevelsMode ?? 'values';
                const labelsAlignH = resolvedStyle.fibLabelsAlignH ?? 'left';
                const labelsAlignV = resolvedStyle.fibLabelsAlignV ?? 'top';
                const showText = resolvedStyle.fibShowText !== false;
                const textAlignH = resolvedStyle.fibTextAlignH ?? 'center';
                const textAlignV = resolvedStyle.fibTextAlignV ?? 'middle';
                const fibFontSize = Math.max(9, Math.min(28, resolvedStyle.fibFontSize ?? 12));
                const backdropColor = chartBgColor ?? (theme === 'dark' ? '#0B0E14' : '#F8FAFC');

                const visX1 = Math.max(0, x1);
                const visX2 = Math.min(plotW, x2);
                const getSvgX = (alignH: 'left' | 'center' | 'right') => {
                  if (alignH === 'center') {
                    return { x: (visX1 + visX2) * 0.5, anchor: 'middle' as const };
                  }
                  if (alignH === 'right') {
                    return { x: visX2 - 4, anchor: 'end' as const };
                  }
                  return { x: visX1 + 4, anchor: 'start' as const };
                };
                const getSvgY = (ly: number, alignV: 'top' | 'middle' | 'bottom') => {
                  if (alignV === 'middle') {
                    return { y: ly, baseline: 'central' as const };
                  }
                  if (alignV === 'bottom') {
                    return { y: ly + 4, baseline: 'hanging' as const };
                  }
                  return { y: ly - 4, baseline: 'auto' as const };
                };

                return (
                  <g opacity={draftOpacity}>
                    {resolvedStyle.fibShowTrendline !== false && (
                      <line
                        x1={p1.x}
                        y1={p1.y}
                        x2={mouseScreen.x}
                        y2={mouseScreen.y}
                        stroke={draftColor}
                        strokeOpacity={0.6}
                        strokeWidth={1}
                        strokeDasharray="4 4"
                      />
                    )}
                    {resolvedStyle.fibShowBg !== false &&
                      levels.length >= 2 &&
                      levels.slice(0, -1).map((cfg, idx) => {
                        const yA = zeroY + dy * cfg.level;
                        const yB = zeroY + dy * levels[idx + 1].level;
                        const bandColor = cfg.color ? resolveStrokeColor(cfg.color) : draftColor;
                        return (
                          <rect
                            key={`band_${cfg.level}`}
                            x={x1}
                            y={Math.min(yA, yB)}
                            width={Math.max(0, x2 - x1)}
                            height={Math.abs(yB - yA)}
                            fill={bandColor}
                            fillOpacity={idx % 2 === 0 ? 0.06 : 0.03}
                          />
                        );
                      })}
                    {levels.map((cfg) => {
                      const lvlColor = cfg.color ? resolveStrokeColor(cfg.color) : draftColor;
                      const ly = zeroY + dy * cfg.level;
                      const levelPrice = zeroPrice + dp * cfg.level;
                      const levelStr = showLevels
                        ? levelsMode === 'percent'
                          ? `${Number((cfg.level * 100).toFixed(2))}%`
                          : String(cfg.level)
                        : '';
                      const priceStr = showPrices ? levelPrice.toFixed(spec.decimals) : '';
                      const combinedLabel =
                        levelStr && priceStr
                          ? `${levelStr} (${priceStr})`
                          : levelStr || priceStr;
                      const customText = showText && cfg.text ? cfg.text.trim() : '';

                      const lblX = getSvgX(labelsAlignH);
                      const lblY = getSvgY(ly, labelsAlignV);
                      const txtX = getSvgX(textAlignH);
                      const txtY = getSvgY(ly, textAlignV);

                      let finalTxtX = txtX.x;
                      let finalTxtY = txtY.y;
                      let finalTxtBaseline = txtY.baseline;
                      if (
                        combinedLabel &&
                        customText &&
                        labelsAlignH === textAlignH &&
                        labelsAlignV === textAlignV
                      ) {
                        const estLblW = combinedLabel.length * fibFontSize * 0.62;
                        if (textAlignH === 'left') {
                          finalTxtX = lblX.x + estLblW + 8;
                        } else if (textAlignH === 'right') {
                          finalTxtX = lblX.x - estLblW - 8;
                        } else if (textAlignV === 'top') {
                          finalTxtY = txtY.y - (fibFontSize + 3);
                        } else {
                          finalTxtY = txtY.y + (fibFontSize + 3);
                          if (textAlignV === 'middle') {
                            finalTxtBaseline = 'hanging';
                          }
                        }
                      }

                      return (
                        <g key={cfg.level}>
                          <line
                            x1={x1}
                            y1={ly}
                            x2={x2}
                            y2={ly}
                            stroke={lvlColor}
                            strokeWidth={draftWidth >= 2 ? 1.25 : 1}
                            strokeDasharray={draftDash}
                          />
                          {visX2 > visX1 + 8 && combinedLabel && (
                            <text
                              x={lblX.x}
                              y={lblY.y}
                              textAnchor={lblX.anchor}
                              dominantBaseline={lblY.baseline}
                              fill={lvlColor}
                              fontSize={fibFontSize}
                              fontFamily="JetBrains Mono, ui-monospace, monospace"
                              stroke={labelsAlignV === 'middle' ? backdropColor : undefined}
                              strokeWidth={labelsAlignV === 'middle' ? 4 : undefined}
                              paintOrder={labelsAlignV === 'middle' ? 'stroke' : undefined}
                            >
                              {combinedLabel}
                            </text>
                          )}
                          {visX2 > visX1 + 8 && customText && (
                            <text
                              x={finalTxtX}
                              y={finalTxtY}
                              textAnchor={txtX.anchor}
                              dominantBaseline={finalTxtBaseline}
                              fill={lvlColor}
                              fontSize={fibFontSize}
                              fontFamily="JetBrains Mono, ui-monospace, monospace"
                              stroke={finalTxtBaseline === 'central' ? backdropColor : undefined}
                              strokeWidth={finalTxtBaseline === 'central' ? 4 : undefined}
                              paintOrder={finalTxtBaseline === 'central' ? 'stroke' : undefined}
                            >
                              {customText}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </g>
                );
              }

              return null;
            })()}

          {/* Freehand brush draft */}
          {brushPoints &&
            brushPoints.length > 1 &&
            (() => {
              const pts = brushPoints
                .map((p) => chartToScreen(p))
                .filter((p): p is { x: number; y: number } => p !== null);
              if (pts.length < 2) return null;
              return (
                <polyline
                  points={pts.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill="none"
                  stroke={resolveStrokeColor(resolvedStyle.color)}
                  strokeOpacity={Math.max(0.1, Math.min(1, resolvedStyle.opacity ?? 1))}
                  strokeWidth={resolvedStyle.lineWidth}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            })()}

          {/* Ruler / Measure Box */}
          {measureBox &&
            (() => {
              const s1 = chartToScreen(measureBox.p1);
              const s2 = chartToScreen(measureBox.p2);
              if (!s1 || !s2) return null;
              const x = Math.min(s1.x, s2.x);
              const y = Math.min(s1.y, s2.y);
              const w = Math.abs(s2.x - s1.x);
              const h = Math.abs(s2.y - s1.y);
              const diff = measureBox.p2.price - measureBox.p1.price;
              const pips = (diff * spec.pipScale).toFixed(1);
              const pct =
                measureBox.p1.price > 0
                  ? ((diff / measureBox.p1.price) * 100).toFixed(2)
                  : '0.00';
              const bars = Math.abs(Math.round((measureBox.p2.time - measureBox.p1.time) / tfSeconds));
              const isUp = diff >= 0;
              const boxColor = isUp ? '#2962FF' : '#F23645';

              return (
                <g className="pointer-events-none">
                  <rect
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    fill={boxColor}
                    fillOpacity={0.14}
                    stroke={boxColor}
                    strokeWidth={1}
                  />
                  <rect
                    x={x + w / 2 - 78}
                    y={isUp ? y - 34 : y + h + 6}
                    width={156}
                    height={28}
                    rx={4}
                    fill={boxColor}
                  />
                  <text
                    x={x + w / 2}
                    y={(isUp ? y - 34 : y + h + 6) + 17}
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontSize="10"
                    fontWeight="600"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {diff >= 0 ? '+' : ''}
                    {pips}p ({diff >= 0 ? '+' : ''}
                    {pct}%) · {bars} bars
                  </text>
                </g>
              );
            })()}

          {/* Magnet Snap Indicator */}
          {effectiveMagnetMode !== 'off' &&
            activeTool !== 'cursor' &&
            mouseChart &&
            (() => {
              const snapped = chartToScreen(mouseChart);
              if (!snapped) return null;
              const isStrong = effectiveMagnetMode === 'strong';
              return (
                <circle
                  cx={snapped.x}
                  cy={snapped.y}
                  r={isStrong ? 4.5 : 4}
                  fill={isStrong ? '#2962FF' : 'none'}
                  fillOpacity={isStrong ? 0.28 : 0}
                  stroke="#2962FF"
                  strokeWidth={isStrong ? 1.75 : 1.5}
                  className="pointer-events-none"
                />
              );
            })()}
        </svg>
      )}

      {/* Multi-point Path helper hint */}
      {activeTool === 'path' && draftPoints.length >= 2 && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded bg-slate-900/90 dark:bg-[#111620]/95 border border-slate-700 dark:border-[#262E3D] text-[11px] font-medium text-white shadow-lg">
          Double-click or press Enter to finish Path · Esc to cancel
        </div>
      )}

      {/* Text / Callout Note Input Popover */}
      {textPrompt && (
        <div
          style={{
            left: Math.max(
              12,
              Math.min(textPrompt.x, (containerRef.current?.clientWidth ?? 400) - 240)
            ),
            top: Math.max(12, Math.min(textPrompt.y, (containerRef.current?.clientHeight ?? 300) - 130)),
          }}
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute z-30 bg-white dark:bg-[#111620] border border-slate-200 dark:border-[#1E2634] p-3 rounded-md shadow-xl space-y-2 w-56"
        >
          <div className="text-xs font-semibold text-slate-900 dark:text-[#E6ECF5]">
            {textPrompt.mode === 'callout' ? 'Add Callout Note' : 'Add Chart Note'}
          </div>
          <input
            type="text"
            value={textContent}
            onChange={(e) => setTextContent(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSaveText();
              if (e.key === 'Escape') setTextPrompt(null);
            }}
            placeholder="Type annotation..."
            autoFocus
            className="w-full px-2.5 py-1.5 text-xs rounded bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#1E2634] text-slate-900 dark:text-[#E6ECF5] focus:outline-none focus:border-[#2962FF]"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setTextPrompt(null)}
              className="px-2.5 py-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveText}
              className="px-3 py-1 text-xs font-medium bg-[#2962FF] text-white rounded hover:bg-[#1E53E5] cursor-pointer"
            >
              Add
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
