import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChartCoordinateApi } from '../chart/CustomChartCanvas';
import {
  PRICE_AXIS_WIDTH,
  TIME_AXIS_HEIGHT,
  findNearestCandleIndex,
} from '../chart/chartMath';
import type { DrawingItem, DrawingPoint, DrawingToolType } from '../types/drawings';
import { INSTRUMENTS, TIMEFRAMES, type CandleBar, type InstrumentId, type TimeframeId } from '../types/forex';

interface DrawingCanvasProps {
  chartApi: ChartCoordinateApi | null;
  instrument: InstrumentId;
  timeframe: TimeframeId;
  candles: CandleBar[];
  theme: 'dark' | 'light';
  activeTool: DrawingToolType;
  drawings: DrawingItem[];
  selectedId: string | null;
  onSelectDrawing: (id: string | null) => void;
  onAddDrawing: (item: DrawingItem) => void;
  onUpdateDrawing: (id: string, points: DrawingPoint[]) => void;
  onDeleteDrawing: (id: string) => void;
  onCancelTool: () => void;
  color: string;
  lineWidth: number;
  magnetEnabled: boolean;
  drawingsLocked: boolean;
  drawingsHidden: boolean;
}

type DragState =
  | { mode: 'handle'; id: string; pointIndex: number }
  | { mode: 'move'; id: string; startPoint: DrawingPoint; origPoints: DrawingPoint[] };

export function DrawingCanvas({
  chartApi,
  instrument,
  timeframe,
  candles,
  theme,
  activeTool,
  drawings,
  selectedId,
  onSelectDrawing,
  onAddDrawing,
  onUpdateDrawing,
  onDeleteDrawing,
  onCancelTool,
  color,
  lineWidth,
  magnetEnabled,
  drawingsLocked,
  drawingsHidden,
}: DrawingCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [draftPoints, setDraftPoints] = useState<DrawingPoint[]>([]);
  const [mouseScreen, setMouseScreen] = useState<{ x: number; y: number } | null>(null);
  const [mouseChart, setMouseChart] = useState<DrawingPoint | null>(null);
  const [brushPoints, setBrushPoints] = useState<DrawingPoint[] | null>(null);
  const [measureBox, setMeasureBox] = useState<{ p1: DrawingPoint; p2: DrawingPoint; locked: boolean } | null>(null);
  const [textPrompt, setTextPrompt] = useState<{ x: number; y: number; point: DrawingPoint } | null>(null);
  const [textContent, setTextContent] = useState('');
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [, setRenderTick] = useState(0);

  const spec = INSTRUMENTS[instrument];
  const tfSeconds = useMemo(
    () => TIMEFRAMES.find((t) => t.id === timeframe)?.seconds ?? 3600,
    [timeframe]
  );

  // Ordered deduplicated candles for magnet snapping
  const orderedCandles = useMemo(() => {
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
    (!drawingsHidden && drawings.length > 0) ||
    draftPoints.length > 0 ||
    brushPoints !== null ||
    measureBox !== null ||
    textPrompt !== null;

  // Keep SVG coordinates synchronized on pan, zoom, price scale drag, or resize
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

  // Forward wheel zoom/pan events to the underlying chart canvas when drawing tools capture pointer events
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

  // Convert screen (x, y) -> chart (time, price), with optional weak magnet snap to OHLC
  const screenToChart = useCallback(
    (clientX: number, clientY: number, applyMagnet = false): { point: DrawingPoint; x: number; y: number } | null => {
      if (!chartApi || !containerRef.current) return null;
      const rect = containerRef.current.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;

      const time = chartApi.coordinateToTime(x);
      const price = chartApi.coordinateToPrice(y);
      if (time === null || price === null) return null;

      let finalPrice = price;

      if (applyMagnet && orderedCandles.length > 0) {
        const idx = findNearestCandleIndex(orderedCandles, time);
        const bar = orderedCandles[idx];
        const barX = chartApi.timeToCoordinate(bar.time);
        if (barX !== null && Math.abs(barX - x) < 28) {
          const candidates = [bar.open, bar.high, bar.low, bar.close];
          let bestPrice = finalPrice;
          let bestDist = 24;
          for (const cand of candidates) {
            const cy = chartApi.priceToCoordinate(cand);
            if (cy !== null) {
              const dist = Math.abs(cy - y);
              if (dist < bestDist) {
                bestDist = dist;
                bestPrice = cand;
              }
            }
          }
          finalPrice = bestPrice;
        }
      }

      return { point: { time, price: finalPrice }, x, y };
    },
    [chartApi, orderedCandles]
  );

  // Convert chart (time, price) -> screen pixels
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

  // Global mouse move/up for dragging handles, moving drawings, and freehand brush
  useEffect(() => {
    if (!dragState && !brushPoints) return;

    const handleMove = (e: MouseEvent) => {
      const coords = screenToChart(e.clientX, e.clientY, magnetEnabled);
      if (!coords) return;

      if (brushPoints) {
        setBrushPoints((prev) => {
          if (!prev) return null;
          const last = prev[prev.length - 1];
          const lastPx = last ? chartToScreen(last) : null;
          if (lastPx && Math.hypot(coords.x - lastPx.x, coords.y - lastPx.y) < 4) {
            return prev;
          }
          return [...prev, coords.point];
        });
        return;
      }

      if (dragState) {
        const target = drawings.find((d) => d.id === dragState.id);
        if (!target) return;

        if (dragState.mode === 'handle') {
          const nextPts = target.points.map((pt, i) =>
            i === dragState.pointIndex ? coords.point : pt
          );
          onUpdateDrawing(dragState.id, nextPts);
        } else if (dragState.mode === 'move') {
          const dt = coords.point.time - dragState.startPoint.time;
          const dp = coords.point.price - dragState.startPoint.price;
          const nextPts = dragState.origPoints.map((pt) => ({
            time: pt.time + dt,
            price: pt.price + dp,
          }));
          onUpdateDrawing(dragState.id, nextPts);
        }
      }
    };

    const handleUp = () => {
      if (brushPoints && brushPoints.length > 1) {
        onAddDrawing({
          id: `drawing_${Date.now()}`,
          type: 'brush',
          points: brushPoints,
          color,
          lineWidth,
        });
      }
      setBrushPoints(null);
      setDragState(null);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [
    dragState,
    brushPoints,
    drawings,
    screenToChart,
    chartToScreen,
    magnetEnabled,
    onUpdateDrawing,
    onAddDrawing,
    color,
    lineWidth,
  ]);

  // Escape & Delete keyboard handling
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.key === 'Escape') {
        if (draftPoints.length > 0 || brushPoints || textPrompt || measureBox) {
          setDraftPoints([]);
          setBrushPoints(null);
          setTextPrompt(null);
          setMeasureBox(null);
        } else if (activeTool !== 'cursor') {
          onCancelTool();
        } else {
          onSelectDrawing(null);
        }
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId && !drawingsLocked) {
        onDeleteDrawing(selectedId);
        onSelectDrawing(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTool,
    selectedId,
    drawingsLocked,
    draftPoints.length,
    brushPoints,
    textPrompt,
    measureBox,
    onCancelTool,
    onDeleteDrawing,
    onSelectDrawing,
  ]);

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || activeTool === 'cursor') return;
    if (textPrompt) return;

    const coords = screenToChart(e.clientX, e.clientY, magnetEnabled);
    if (!coords) return;

    if (activeTool === 'eraser') {
      return;
    }

    if (activeTool === 'horizontal') {
      onAddDrawing({
        id: `drawing_${Date.now()}`,
        type: 'horizontal',
        points: [coords.point],
        color,
        lineWidth,
      });
      return;
    }

    if (activeTool === 'text') {
      setTextPrompt({ x: coords.x, y: coords.y, point: coords.point });
      setTextContent('');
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
      const defaultWidth = tfSeconds * 20;
      const priceOffset = Math.max(spec.minMove * 100, entry.price * 0.0025);
      const targetPrice = activeTool === 'long' ? entry.price + priceOffset * 2 : entry.price - priceOffset * 2;
      const stopPrice = activeTool === 'long' ? entry.price - priceOffset : entry.price + priceOffset;

      onAddDrawing({
        id: `drawing_${Date.now()}`,
        type: activeTool,
        points: [
          entry,
          { time: entry.time + defaultWidth, price: targetPrice },
          { time: entry.time + defaultWidth, price: stopPrice },
        ],
        color,
        lineWidth,
      });
      return;
    }

    // Two-point tools: trendline, arrow, ray, rectangle, fib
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
        color,
        lineWidth,
      });
      setDraftPoints([]);
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (activeTool === 'cursor') return;
    chartApi?.updateCrosshair(e.clientX, e.clientY, true);
    const coords = screenToChart(e.clientX, e.clientY, magnetEnabled);
    if (!coords) return;
    setMouseScreen({ x: coords.x, y: coords.y });
    setMouseChart(coords.point);

    if (activeTool === 'measure' && measureBox && !measureBox.locked) {
      setMeasureBox({ p1: measureBox.p1, p2: coords.point, locked: false });
    }
  };

  const handleCanvasMouseLeave = () => {
    if (activeTool !== 'cursor') {
      chartApi?.updateCrosshair(0, 0, false);
    }
  };

  const handleSaveText = () => {
    if (!textPrompt || !textContent.trim()) {
      setTextPrompt(null);
      return;
    }
    onAddDrawing({
      id: `drawing_${Date.now()}`,
      type: 'text',
      points: [textPrompt.point],
      color,
      lineWidth,
      text: textContent.trim(),
    });
    setTextPrompt(null);
    setTextContent('');
  };

  const handleItemMouseDown = (item: DrawingItem, e: React.MouseEvent) => {
    if (activeTool === 'eraser') {
      e.stopPropagation();
      onDeleteDrawing(item.id);
      if (selectedId === item.id) onSelectDrawing(null);
      return;
    }
    if (activeTool !== 'cursor') return;
    e.stopPropagation();
    onSelectDrawing(item.id);

    if (!drawingsLocked) {
      const coords = screenToChart(e.clientX, e.clientY, false);
      if (coords) {
        setDragState({
          mode: 'move',
          id: item.id,
          startPoint: coords.point,
          origPoints: item.points,
        });
      }
    }
  };

  const handleAnchorMouseDown = (id: string, pointIndex: number, e: React.MouseEvent) => {
    if (activeTool !== 'cursor' || drawingsLocked) return;
    e.stopPropagation();
    onSelectDrawing(id);
    setDragState({ mode: 'handle', id, pointIndex });
  };

  const renderArrowHead = (x1: number, y1: number, x2: number, y2: number, strokeColor: string, width: number) => {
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
    (!drawingsHidden && drawings.length > 0) ||
    draftPoints.length > 0 ||
    (brushPoints !== null && brushPoints.length > 1) ||
    measureBox !== null ||
    (magnetEnabled && canvasInteractive && mouseChart !== null);

  return (
    <div
      ref={containerRef}
      onMouseDown={handleCanvasMouseDown}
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
        {!drawingsHidden &&
          drawings.map((rawItem) => {
            const item = { ...rawItem, color: resolveStrokeColor(rawItem.color) };
            const isSelected = item.id === selectedId && activeTool === 'cursor';
            const pointerClass =
              activeTool === 'cursor' || activeTool === 'eraser'
                ? 'pointer-events-auto'
                : 'pointer-events-none';

            if (item.points.length === 0) return null;
            const s1 = chartToScreen(item.points[0]);
            if (!s1) return null;

            if (item.type === 'horizontal') {
              return (
                <g
                  key={item.id}
                  onMouseDown={(e) => handleItemMouseDown(item, e)}
                  className={`${pointerClass} ${drawingsLocked ? 'cursor-pointer' : 'cursor-ns-resize'}`}
                >
                  <line
                    x1={0}
                    y1={s1.y}
                    x2="100%"
                    y2={s1.y}
                    stroke={item.color}
                    strokeWidth={item.lineWidth}
                  />
                  <line x1={0} y1={s1.y} x2="100%" y2={s1.y} stroke="transparent" strokeWidth={12} />
                  <text
                    x={14}
                    y={s1.y - 5}
                    fill={item.color}
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {item.points[0].price.toFixed(spec.decimals)}
                  </text>
                  {isSelected && (
                    <circle
                      cx={180}
                      cy={s1.y}
                      r={5}
                      fill="#0B0E14"
                      stroke={item.color}
                      strokeWidth={2}
                    />
                  )}
                </g>
              );
            }

            if (item.type === 'text') {
              return (
                <g
                  key={item.id}
                  onMouseDown={(e) => handleItemMouseDown(item, e)}
                  className={`${pointerClass} ${drawingsLocked ? 'cursor-pointer' : 'cursor-move'}`}
                >
                  <text
                    x={s1.x}
                    y={s1.y}
                    fill={item.color}
                    fontSize="13"
                    fontWeight="600"
                    fontFamily="Plus Jakarta Sans, sans-serif"
                  >
                    {item.text}
                  </text>
                  {isSelected && (
                    <circle
                      cx={s1.x - 8}
                      cy={s1.y - 4}
                      r={4}
                      fill="#0B0E14"
                      stroke={item.color}
                      strokeWidth={2}
                    />
                  )}
                </g>
              );
            }

            if (item.type === 'brush') {
              const screenPts = item.points
                .map((p) => chartToScreen(p))
                .filter((p): p is { x: number; y: number } => p !== null);
              if (screenPts.length < 2) return null;
              const pointsAttr = screenPts.map((p) => `${p.x},${p.y}`).join(' ');
              return (
                <g
                  key={item.id}
                  onMouseDown={(e) => handleItemMouseDown(item, e)}
                  className={`${pointerClass} cursor-pointer`}
                >
                  <polyline
                    points={pointsAttr}
                    fill="none"
                    stroke={item.color}
                    strokeWidth={item.lineWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <polyline
                    points={pointsAttr}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={12}
                  />
                </g>
              );
            }

            if (item.points.length < 2) return null;
            const s2 = chartToScreen(item.points[1]);
            if (!s2) return null;

            if (item.type === 'trendline' || item.type === 'arrow' || item.type === 'ray') {
              let endX = s2.x;
              let endY = s2.y;
              if (item.type === 'ray') {
                const dx = s2.x - s1.x;
                const dy = s2.y - s1.y;
                const len = Math.hypot(dx, dy);
                if (len > 0.5) {
                  endX = s1.x + (dx / len) * 3000;
                  endY = s1.y + (dy / len) * 3000;
                }
              }

              return (
                <g
                  key={item.id}
                  onMouseDown={(e) => handleItemMouseDown(item, e)}
                  className={`${pointerClass} ${drawingsLocked ? 'cursor-pointer' : 'cursor-move'}`}
                >
                  <line
                    x1={s1.x}
                    y1={s1.y}
                    x2={endX}
                    y2={endY}
                    stroke={item.color}
                    strokeWidth={item.lineWidth}
                    strokeLinecap="round"
                  />
                  {item.type === 'arrow' &&
                    renderArrowHead(s1.x, s1.y, s2.x, s2.y, item.color, item.lineWidth)}
                  <line
                    x1={s1.x}
                    y1={s1.y}
                    x2={endX}
                    y2={endY}
                    stroke="transparent"
                    strokeWidth={14}
                  />
                  {isSelected &&
                    [s1, s2].map((pt, idx) => (
                      <circle
                        key={idx}
                        cx={pt.x}
                        cy={pt.y}
                        r={5}
                        fill="#0B0E14"
                        stroke={item.color}
                        strokeWidth={2}
                        onMouseDown={(e) => handleAnchorMouseDown(item.id, idx, e)}
                        className="pointer-events-auto cursor-grab"
                      />
                    ))}
                </g>
              );
            }

            if (item.type === 'rectangle') {
              const rx = Math.min(s1.x, s2.x);
              const ry = Math.min(s1.y, s2.y);
              const rw = Math.abs(s2.x - s1.x);
              const rh = Math.abs(s2.y - s1.y);
              return (
                <g
                  key={item.id}
                  onMouseDown={(e) => handleItemMouseDown(item, e)}
                  className={`${pointerClass} ${drawingsLocked ? 'cursor-pointer' : 'cursor-move'}`}
                >
                  <rect
                    x={rx}
                    y={ry}
                    width={rw}
                    height={rh}
                    fill={item.color}
                    fillOpacity={0.14}
                    stroke={item.color}
                    strokeWidth={item.lineWidth}
                  />
                  {isSelected &&
                    [s1, s2].map((pt, idx) => (
                      <circle
                        key={idx}
                        cx={pt.x}
                        cy={pt.y}
                        r={5}
                        fill="#0B0E14"
                        stroke={item.color}
                        strokeWidth={2}
                        onMouseDown={(e) => handleAnchorMouseDown(item.id, idx, e)}
                        className="pointer-events-auto cursor-nwse-resize"
                      />
                    ))}
                </g>
              );
            }

            if (item.type === 'fib') {
              const x1 = Math.min(s1.x, s2.x);
              const x2 = Math.max(s1.x, s2.x);
              const dy = s2.y - s1.y;
              const dp = item.points[1].price - item.points[0].price;
              const levels = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

              return (
                <g
                  key={item.id}
                  onMouseDown={(e) => handleItemMouseDown(item, e)}
                  className={`${pointerClass} ${drawingsLocked ? 'cursor-pointer' : 'cursor-move'}`}
                >
                  <line
                    x1={s1.x}
                    y1={s1.y}
                    x2={s2.x}
                    y2={s2.y}
                    stroke={item.color}
                    strokeWidth={1}
                    strokeDasharray="4 4"
                    strokeOpacity={0.6}
                  />
                  {levels.map((lvl) => {
                    const ly = s1.y + dy * lvl;
                    const levelPrice = item.points[0].price + dp * lvl;
                    return (
                      <g key={lvl}>
                        <line
                          x1={x1}
                          y1={ly}
                          x2={x2}
                          y2={ly}
                          stroke={item.color}
                          strokeWidth={1}
                        />
                        <line x1={x1} y1={ly} x2={x2} y2={ly} stroke="transparent" strokeWidth={8} />
                        <text
                          x={x1 + 4}
                          y={ly - 3}
                          fill={item.color}
                          fontSize="10"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {lvl} ({levelPrice.toFixed(spec.decimals)})
                        </text>
                      </g>
                    );
                  })}
                  {isSelected &&
                    [s1, s2].map((pt, idx) => (
                      <circle
                        key={idx}
                        cx={pt.x}
                        cy={pt.y}
                        r={5}
                        fill="#0B0E14"
                        stroke={item.color}
                        strokeWidth={2}
                        onMouseDown={(e) => handleAnchorMouseDown(item.id, idx, e)}
                        className="pointer-events-auto cursor-grab"
                      />
                    ))}
                </g>
              );
            }

            if ((item.type === 'long' || item.type === 'short') && item.points.length >= 3) {
              const s3 = chartToScreen(item.points[2]);
              if (!s3) return null;
              const leftX = Math.min(s1.x, s2.x);
              const rightX = Math.max(s1.x, s2.x);
              const boxW = Math.max(40, rightX - leftX);
              const entryP = item.points[0].price;
              const tpP = item.points[1].price;
              const slP = item.points[2].price;
              const reward = Math.abs(tpP - entryP);
              const risk = Math.abs(entryP - slP);
              const rr = risk > 0 ? (reward / risk).toFixed(2) : '—';
              const tpPips = (reward * spec.pipScale).toFixed(1);
              const slPips = (risk * spec.pipScale).toFixed(1);

              return (
                <g
                  key={item.id}
                  onMouseDown={(e) => handleItemMouseDown(item, e)}
                  className={`${pointerClass} ${drawingsLocked ? 'cursor-pointer' : 'cursor-move'}`}
                >
                  {/* Target Zone */}
                  <rect
                    x={leftX}
                    y={Math.min(s1.y, s2.y)}
                    width={boxW}
                    height={Math.abs(s2.y - s1.y)}
                    fill="#089981"
                    fillOpacity={0.18}
                    stroke="#089981"
                    strokeWidth={1}
                  />
                  {/* Stop Zone */}
                  <rect
                    x={leftX}
                    y={Math.min(s1.y, s3.y)}
                    width={boxW}
                    height={Math.abs(s3.y - s1.y)}
                    fill="#F23645"
                    fillOpacity={0.18}
                    stroke="#F23645"
                    strokeWidth={1}
                  />
                  {/* Entry line */}
                  <line
                    x1={leftX}
                    y1={s1.y}
                    x2={leftX + boxW}
                    y2={s1.y}
                    stroke="#94A3B8"
                    strokeWidth={1.25}
                  />
                  {/* R:R Label */}
                  <rect
                    x={leftX + 6}
                    y={s1.y - 10}
                    width={118}
                    height={19}
                    rx={3}
                    fill="#111620"
                    fillOpacity={0.92}
                    stroke="#2B3548"
                    strokeWidth={1}
                  />
                  <text
                    x={leftX + 12}
                    y={s1.y + 3}
                    fill="#E6ECF5"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {item.type === 'long' ? 'L' : 'S'} R:R {rr} ({tpPips}/{slPips}p)
                  </text>

                  {isSelected &&
                    [s1, s2, s3].map((pt, idx) => (
                      <circle
                        key={idx}
                        cx={pt.x}
                        cy={pt.y}
                        r={5}
                        fill="#0B0E14"
                        stroke={idx === 1 ? '#089981' : idx === 2 ? '#F23645' : '#E6ECF5'}
                        strokeWidth={2}
                        onMouseDown={(e) => handleAnchorMouseDown(item.id, idx, e)}
                        className="pointer-events-auto cursor-grab"
                      />
                    ))}
                </g>
              );
            }

            return null;
          })}

        {/* In-progress 2-point draft preview */}
        {draftPoints.length === 1 && mouseScreen && (() => {
          const p1 = chartToScreen(draftPoints[0]);
          if (!p1) return null;

          if (activeTool === 'trendline' || activeTool === 'arrow' || activeTool === 'ray') {
            let endX = mouseScreen.x;
            let endY = mouseScreen.y;
            if (activeTool === 'ray') {
              const dx = mouseScreen.x - p1.x;
              const dy = mouseScreen.y - p1.y;
              const len = Math.hypot(dx, dy);
              if (len > 0.5) {
                endX = p1.x + (dx / len) * 3000;
                endY = p1.y + (dy / len) * 3000;
              }
            }
            return (
              <>
                <line
                  x1={p1.x}
                  y1={p1.y}
                  x2={endX}
                  y2={endY}
                  stroke={color}
                  strokeWidth={lineWidth}
                  strokeDasharray="4 4"
                />
                {activeTool === 'arrow' &&
                  renderArrowHead(p1.x, p1.y, mouseScreen.x, mouseScreen.y, color, lineWidth)}
              </>
            );
          }

          if (activeTool === 'rectangle') {
            return (
              <rect
                x={Math.min(p1.x, mouseScreen.x)}
                y={Math.min(p1.y, mouseScreen.y)}
                width={Math.abs(mouseScreen.x - p1.x)}
                height={Math.abs(mouseScreen.y - p1.y)}
                fill={color}
                fillOpacity={0.14}
                stroke={color}
                strokeWidth={lineWidth}
                strokeDasharray="4 4"
              />
            );
          }

          if (activeTool === 'fib') {
            const x1 = Math.min(p1.x, mouseScreen.x);
            const x2 = Math.max(p1.x, mouseScreen.x);
            const dy = mouseScreen.y - p1.y;
            return (
              <>
                {[0, 0.236, 0.382, 0.5, 0.618, 0.786, 1].map((lvl) => (
                  <line
                    key={lvl}
                    x1={x1}
                    y1={p1.y + dy * lvl}
                    x2={x2}
                    y2={p1.y + dy * lvl}
                    stroke={color}
                    strokeWidth={1}
                    strokeDasharray="3 3"
                  />
                ))}
              </>
            );
          }

          return null;
        })()}

        {/* Freehand brush draft */}
        {brushPoints && brushPoints.length > 1 && (() => {
          const pts = brushPoints
            .map((p) => chartToScreen(p))
            .filter((p): p is { x: number; y: number } => p !== null);
          if (pts.length < 2) return null;
          return (
            <polyline
              points={pts.map((p) => `${p.x},${p.y}`).join(' ')}
              fill="none"
              stroke={color}
              strokeWidth={lineWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })()}

        {/* Ruler / Measure Box */}
        {measureBox && (() => {
          const s1 = chartToScreen(measureBox.p1);
          const s2 = chartToScreen(measureBox.p2);
          if (!s1 || !s2) return null;
          const x = Math.min(s1.x, s2.x);
          const y = Math.min(s1.y, s2.y);
          const w = Math.abs(s2.x - s1.x);
          const h = Math.abs(s2.y - s1.y);
          const diff = measureBox.p2.price - measureBox.p1.price;
          const pips = (diff * spec.pipScale).toFixed(1);
          const pct = measureBox.p1.price > 0 ? ((diff / measureBox.p1.price) * 100).toFixed(2) : '0.00';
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
        {magnetEnabled && activeTool !== 'cursor' && mouseChart && (() => {
          const snapped = chartToScreen(mouseChart);
          if (!snapped) return null;
          return (
            <circle
              cx={snapped.x}
              cy={snapped.y}
              r={4}
              fill="none"
              stroke="#2962FF"
              strokeWidth={1.5}
              className="pointer-events-none"
            />
          );
        })()}
      </svg>
      )}

      {/* Text Note Input Popover */}
      {textPrompt && (
        <div
          style={{ left: Math.min(textPrompt.x, (containerRef.current?.clientWidth ?? 400) - 240), top: textPrompt.y }}
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute z-30 bg-white dark:bg-[#111620] border border-slate-200 dark:border-[#1E2634] p-3 rounded-md shadow-xl space-y-2 w-56"
        >
          <div className="text-xs font-semibold text-slate-900 dark:text-[#E6ECF5]">
            Add Chart Note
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
