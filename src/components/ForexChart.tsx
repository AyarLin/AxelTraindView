import { AlertCircle, KeyRound, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  CustomChartCanvas,
  type ChartCoordinateApi,
  type HoveredCandleInfo,
} from '../chart/CustomChartCanvas';
import {
  isDrawingVisibleOnTimeframe,
  type DrawingItem,
  type DrawingPoint,
  type DrawingToolType,
} from '../types/drawings';
import { DEFAULT_CHART_SETTINGS, type ChartSettings, type ChartTimezone } from '../types/settings';
import {
  INSTRUMENTS,
  TIMEFRAMES,
  type CandleBar,
  type InstrumentId,
  type InstrumentQuote,
  type OandaStatusResponse,
  type TimeframeId,
} from '../types/forex';
import {
  loadFavoriteTools,
  loadInstrumentDrawings,
  saveFavoriteTools,
  saveInstrumentDrawings,
} from '../utils/drawingUtils';
import {
  formatPrice,
  formatSignedPct,
  formatSignedPriceDiff,
  formatSpreadPips,
  formatUtcTime,
  formatVolume,
} from '../utils/formatters';
import { DrawingCanvas } from './DrawingCanvas';
import { DrawingSettingsModal } from './DrawingSettingsModal';
import { DrawingToolbar } from './DrawingToolbar';
import { FavoritesToolbar } from './FavoritesToolbar';
import { ObjectTreePanel } from './ObjectTreePanel';
import { SelectedDrawingBar } from './SelectedDrawingBar';

export interface ForexChartHandle {
  resetZoom: () => void;
}

function UtcClockBadge({ timezone }: { timezone: ChartTimezone }) {
  const [utcClock, setUtcClock] = useState<number>(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const id = window.setInterval(() => setUtcClock(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="text-[11px] font-mono text-slate-500 dark:text-[#8693A6] tabular-nums">
      {formatUtcTime(utcClock, timezone)}
    </div>
  );
}

function OhlcvBarValues({
  latestCandle,
  decimals,
  showOhlcv,
  showBarChange,
  showVolume,
  bullColor,
  bearColor,
  hoverListenerRef,
}: {
  latestCandle: CandleBar | null;
  decimals: number;
  showOhlcv: boolean;
  showBarChange: boolean;
  showVolume: boolean;
  bullColor: string;
  bearColor: string;
  hoverListenerRef: React.RefObject<((bar: HoveredCandleInfo | null) => void) | null>;
}) {
  const [hoveredBar, setHoveredBar] = useState<HoveredCandleInfo | null>(null);

  useEffect(() => {
    hoverListenerRef.current = setHoveredBar;
    return () => {
      hoverListenerRef.current = null;
    };
  }, [hoverListenerRef]);

  const activeBar = hoveredBar ?? latestCandle;
  if (!activeBar) return null;

  const barDelta = activeBar.close - activeBar.open;
  const barDeltaPct =
    activeBar.open > 0 ? ((activeBar.close - activeBar.open) / activeBar.open) * 100 : null;
  const isUp = barDelta >= 0;
  const valColor = isUp ? bullColor : bearColor;

  if (!showOhlcv && !showBarChange && !showVolume) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-mono tabular-nums">
      {showOhlcv && (
        <>
          <span className="text-slate-500 dark:text-[#8693A6]">
            O <span style={{ color: valColor }}>{formatPrice(activeBar.open, decimals)}</span>
          </span>
          <span className="text-slate-500 dark:text-[#8693A6]">
            H <span style={{ color: valColor }}>{formatPrice(activeBar.high, decimals)}</span>
          </span>
          <span className="text-slate-500 dark:text-[#8693A6]">
            L <span style={{ color: valColor }}>{formatPrice(activeBar.low, decimals)}</span>
          </span>
          <span className="text-slate-500 dark:text-[#8693A6]">
            C <span style={{ color: valColor }}>{formatPrice(activeBar.close, decimals)}</span>
          </span>
        </>
      )}
      {showBarChange && (
        <span style={{ color: valColor }}>
          {formatSignedPriceDiff(barDelta, decimals)} ({formatSignedPct(barDeltaPct)})
        </span>
      )}
      {showVolume && (
        <span className="text-slate-500 dark:text-[#8693A6] hidden sm:inline">
          Vol{' '}
          <span className="text-slate-700 dark:text-[#CBD5E1]">
            {formatVolume(activeBar.volume)}
          </span>
        </span>
      )}
    </div>
  );
}

interface ForexChartProps {
  ref?: React.Ref<ForexChartHandle>;
  instrument: InstrumentId;
  timeframe: TimeframeId;
  onSelectTimeframe: (tf: TimeframeId) => void;
  candles: CandleBar[];
  quote: InstrumentQuote | null;
  theme: 'dark' | 'light';
  showVolume: boolean;
  showBidAsk: boolean;
  magnetEnabled: boolean;
  settings?: ChartSettings;
  onToggleMagnet: () => void;
  loading: boolean;
  loadingHistory?: boolean;
  error: string | null;
  status: OandaStatusResponse | null;
  onRetry: () => void;
  onLoadMoreHistory?: () => void;
}

export function ForexChart({
  ref,
  instrument,
  timeframe,
  onSelectTimeframe,
  candles,
  quote,
  theme,
  showVolume,
  showBidAsk,
  magnetEnabled,
  settings = DEFAULT_CHART_SETTINGS,
  onToggleMagnet,
  loading,
  loadingHistory = false,
  error,
  status,
  onRetry,
  onLoadMoreHistory,
}: ForexChartProps) {
  const [chartApi, setChartApi] = useState<ChartCoordinateApi | null>(null);
  const chartApiRef = useRef<ChartCoordinateApi | null>(null);
  const onLoadMoreHistoryRef = useRef(onLoadMoreHistory);
  onLoadMoreHistoryRef.current = onLoadMoreHistory;

  const setChartRef = useCallback((instance: ChartCoordinateApi | null) => {
    chartApiRef.current = instance;
    setChartApi(instance);
  }, []);

  const [drawings, setDrawings] = useState<DrawingItem[]>(() => loadInstrumentDrawings(instrument));
  const drawingsRef = useRef<DrawingItem[]>(drawings);
  drawingsRef.current = drawings;

  const undoStackRef = useRef<DrawingItem[][]>([]);
  const redoStackRef = useRef<DrawingItem[][]>([]);
  const [, setHistoryVersion] = useState(0);

  const [activeTool, setActiveTool] = useState<DrawingToolType>('cursor');
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [editingDrawingId, setEditingDrawingId] = useState<string | null>(null);
  const [drawingColor, setDrawingColor] = useState<string>('#E6ECF5');
  const [drawingWidth, setDrawingWidth] = useState<number>(2);
  const [stayInDrawingMode, setStayInDrawingMode] = useState<boolean>(false);
  const [drawingsLocked, setDrawingsLocked] = useState<boolean>(false);
  const [drawingsHidden, setDrawingsHidden] = useState<boolean>(false);
  const [favoritesBarVisible, setFavoritesBarVisible] = useState<boolean>(true);
  const [objectTreeOpen, setObjectTreeOpen] = useState<boolean>(false);
  const [favoriteTools, setFavoriteTools] = useState<DrawingToolType[]>(() => loadFavoriteTools());

  const hoverListenerRef = useRef<((bar: HoveredCandleInfo | null) => void) | null>(null);
  const handleHoverBar = useCallback((bar: HoveredCandleInfo | null) => {
    hoverListenerRef.current?.(bar);
  }, []);

  const spec = INSTRUMENTS[instrument];
  const tfSeconds = useMemo(
    () => TIMEFRAMES.find((t) => t.id === timeframe)?.seconds ?? 3600,
    [timeframe]
  );

  // Switch drawings only when instrument changes (synced across all timeframes!)
  useEffect(() => {
    const loaded = loadInstrumentDrawings(instrument);
    setDrawings(loaded);
    undoStackRef.current = [];
    redoStackRef.current = [];
    setHistoryVersion((v) => v + 1);
    setSelectedDrawingId(null);
    setEditingDrawingId(null);
    setActiveTool('cursor');
  }, [instrument]);

  useEffect(() => {
    saveInstrumentDrawings(instrument, drawings);
  }, [drawings, instrument]);

  useEffect(() => {
    saveFavoriteTools(favoriteTools);
  }, [favoriteTools]);

  // Clear selection if selected drawing is hidden on newly switched timeframe
  useEffect(() => {
    if (!selectedDrawingId) return;
    const item = drawings.find((d) => d.id === selectedDrawingId);
    if (!item || !isDrawingVisibleOnTimeframe(item, timeframe)) {
      setSelectedDrawingId(null);
    }
  }, [timeframe, drawings, selectedDrawingId]);

  const visibleDrawings = useMemo(
    () => drawings.filter((d) => isDrawingVisibleOnTimeframe(d, timeframe)),
    [drawings, timeframe]
  );

  const selectedItem = useMemo(
    () => drawings.find((d) => d.id === selectedDrawingId) ?? null,
    [drawings, selectedDrawingId]
  );

  const editingItem = useMemo(
    () => drawings.find((d) => d.id === editingDrawingId) ?? null,
    [drawings, editingDrawingId]
  );

  const commitDrawings = useCallback((updater: (prev: DrawingItem[]) => DrawingItem[]) => {
    const prev = drawingsRef.current;
    const next = updater(prev);
    if (next === prev) return;
    undoStackRef.current = [...undoStackRef.current.slice(-49), prev];
    redoStackRef.current = [];
    setDrawings(next);
    setHistoryVersion((v) => v + 1);
  }, []);

  const handleUndo = useCallback(() => {
    if (undoStackRef.current.length === 0) return;
    const prev = undoStackRef.current[undoStackRef.current.length - 1];
    undoStackRef.current = undoStackRef.current.slice(0, -1);
    redoStackRef.current = [...redoStackRef.current, drawingsRef.current];
    setDrawings(prev);
    setSelectedDrawingId((cur) => (cur && prev.some((d) => d.id === cur) ? cur : null));
    setHistoryVersion((v) => v + 1);
  }, []);

  const handleRedo = useCallback(() => {
    if (redoStackRef.current.length === 0) return;
    const next = redoStackRef.current[redoStackRef.current.length - 1];
    redoStackRef.current = redoStackRef.current.slice(0, -1);
    undoStackRef.current = [...undoStackRef.current, drawingsRef.current];
    setDrawings(next);
    setSelectedDrawingId((cur) => (cur && next.some((d) => d.id === cur) ? cur : null));
    setHistoryVersion((v) => v + 1);
  }, []);

  const handleAddDrawing = useCallback(
    (item: DrawingItem) => {
      commitDrawings((prev) => [...prev, item]);
      setSelectedDrawingId(item.id);
      if (!stayInDrawingMode && activeTool !== 'brush') {
        setActiveTool('cursor');
      }
    },
    [commitDrawings, stayInDrawingMode, activeTool]
  );

  const handleCommitClonedDrawing = useCallback(
    (item: DrawingItem) => {
      commitDrawings((prev) => [...prev, item]);
      setSelectedDrawingId(item.id);
    },
    [commitDrawings]
  );

  const handleUpdateDrawingPoints = useCallback(
    (id: string, points: DrawingPoint[]) => {
      commitDrawings((prev) => prev.map((d) => (d.id === id ? { ...d, points } : d)));
    },
    [commitDrawings]
  );

  const handleUpdateDrawingPatch = useCallback(
    (id: string, patch: Partial<DrawingItem>) => {
      commitDrawings((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
    },
    [commitDrawings]
  );

  const handleCloneDrawing = useCallback(
    (id: string) => {
      const source = drawingsRef.current.find((d) => d.id === id);
      if (!source) return;
      const dtOffset = tfSeconds * 4;
      const dpOffset = spec.minMove * 25;
      const cloned: DrawingItem = {
        ...source,
        id: `drawing_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        locked: false,
        name: source.name ? `${source.name} (copy)` : undefined,
        points: source.points.map((p) => ({
          time: p.time + dtOffset,
          price: source.type === 'vertical' ? p.price : p.price - dpOffset,
        })),
      };
      commitDrawings((prev) => [...prev, cloned]);
      setSelectedDrawingId(cloned.id);
    },
    [commitDrawings, spec.minMove, tfSeconds]
  );

  const handleDeleteDrawing = useCallback(
    (id: string) => {
      const target = drawingsRef.current.find((d) => d.id === id);
      if (target?.locked) return;
      commitDrawings((prev) => prev.filter((d) => d.id !== id));
      setSelectedDrawingId((cur) => (cur === id ? null : cur));
      setEditingDrawingId((cur) => (cur === id ? null : cur));
    },
    [commitDrawings]
  );

  const handleChangeColor = (nextColor: string) => {
    setDrawingColor(nextColor);
    if (selectedDrawingId) {
      handleUpdateDrawingPatch(selectedDrawingId, { color: nextColor });
    }
  };

  const handleChangeLineWidth = (nextWidth: number) => {
    setDrawingWidth(nextWidth);
    if (selectedDrawingId) {
      handleUpdateDrawingPatch(selectedDrawingId, { lineWidth: nextWidth });
    }
  };

  const handleRemoveSelectedOrAll = useCallback(() => {
    if (selectedDrawingId) {
      handleDeleteDrawing(selectedDrawingId);
    } else {
      commitDrawings((prev) => prev.filter((d) => d.locked));
    }
  }, [selectedDrawingId, handleDeleteDrawing, commitDrawings]);

  const handleToggleFavoriteTool = useCallback((tool: DrawingToolType) => {
    setFavoriteTools((prev) =>
      prev.includes(tool) ? prev.filter((t) => t !== tool) : [...prev, tool]
    );
  }, []);

  // Global Ctrl+Z / Ctrl+Y / Ctrl+D and Alt+T/H/J/V/C shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      const key = e.key.toLowerCase();

      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        if (key === 't') {
          e.preventDefault();
          setActiveTool('trendline');
          return;
        }
        if (key === 'h') {
          e.preventDefault();
          setActiveTool('horizontal');
          return;
        }
        if (key === 'j') {
          e.preventDefault();
          setActiveTool('horizontal_ray');
          return;
        }
        if (key === 'v') {
          e.preventDefault();
          setActiveTool('vertical');
          return;
        }
        if (key === 'c') {
          e.preventDefault();
          setActiveTool('crossline');
          return;
        }
      }

      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;

      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        handleRedo();
      } else if (key === 'd' && selectedDrawingId) {
        e.preventDefault();
        handleCloneDrawing(selectedDrawingId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, handleCloneDrawing, selectedDrawingId]);

  const handleResetZoom = useCallback(() => {
    chartApiRef.current?.resetZoom();
  }, []);

  const handlePlotClick = useCallback(() => {
    setSelectedDrawingId(null);
  }, []);

  const handleApplyDateRange = (preset: '1D' | '5D' | '1M' | '3M' | '6M' | 'YTD' | '1Y' | 'All') => {
    if (!chartApiRef.current || candles.length === 0) return;
    const firstTime = candles[0].time;
    const lastTime = candles[candles.length - 1].time;

    if (preset === 'All') {
      chartApiRef.current.setVisibleTimeRange(firstTime, lastTime);
      return;
    }

    const day = 86400;
    let fromTime = lastTime - day;
    if (preset === '5D') fromTime = lastTime - 5 * day;
    else if (preset === '1M') fromTime = lastTime - 30 * day;
    else if (preset === '3M') fromTime = lastTime - 90 * day;
    else if (preset === '6M') fromTime = lastTime - 180 * day;
    else if (preset === '1Y') fromTime = lastTime - 365 * day;
    else if (preset === 'YTD') {
      const d = new Date(lastTime * 1000);
      fromTime = Math.floor(Date.UTC(d.getUTCFullYear(), 0, 1) / 1000);
    }

    if (fromTime < firstTime) {
      onLoadMoreHistoryRef.current?.();
    }
    chartApiRef.current.setVisibleTimeRange(Math.max(firstTime, fromTime), lastTime);
  };

  useImperativeHandle(
    ref,
    () => ({
      resetZoom: handleResetZoom,
    }),
    [handleResetZoom]
  );

  const needsSetup = status !== null && !status.configured;

  return (
    <div className="flex-1 flex min-w-0 min-h-0 relative bg-slate-50 dark:bg-[#0B0E14]">
      {/* Docked Left Drawing Toolbar Rail */}
      <DrawingToolbar
        activeTool={activeTool}
        onSelectTool={setActiveTool}
        favoriteTools={favoriteTools}
        onToggleFavoriteTool={handleToggleFavoriteTool}
        magnetEnabled={magnetEnabled}
        onToggleMagnet={onToggleMagnet}
        stayInDrawingMode={stayInDrawingMode}
        onToggleStayInDrawingMode={() => setStayInDrawingMode((v) => !v)}
        drawingsLocked={drawingsLocked}
        onToggleDrawingsLocked={() => setDrawingsLocked((v) => !v)}
        drawingsHidden={drawingsHidden}
        onToggleDrawingsHidden={() => setDrawingsHidden((v) => !v)}
        favoritesBarVisible={favoritesBarVisible}
        onToggleFavoritesBar={() => setFavoritesBarVisible((v) => !v)}
        objectTreeOpen={objectTreeOpen}
        onToggleObjectTree={() => setObjectTreeOpen((v) => !v)}
        canUndo={undoStackRef.current.length > 0}
        canRedo={redoStackRef.current.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onZoomReset={handleResetZoom}
        onRemoveSelectedOrAll={handleRemoveSelectedOrAll}
        hasSelection={selectedDrawingId !== null}
        drawingCount={drawings.length}
      />

      {/* Object Tree / Layers Panel */}
      <ObjectTreePanel
        open={objectTreeOpen}
        onClose={() => setObjectTreeOpen(false)}
        drawings={drawings}
        selectedId={selectedDrawingId}
        spec={spec}
        onSelect={(id) => {
          setActiveTool('cursor');
          setSelectedDrawingId(id);
        }}
        onUpdate={handleUpdateDrawingPatch}
        onClone={handleCloneDrawing}
        onDelete={handleDeleteDrawing}
        onOpenSettings={(id) => setEditingDrawingId(id)}
        onClearAll={() => commitDrawings((prev) => prev.filter((d) => d.locked))}
      />

      {/* Right Column: Mobile TF Bar + Custom Canvas Chart + Bottom Range Bar */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Mobile Timeframe Bar */}
        <div className="md:hidden flex items-center justify-between gap-2 px-3 py-1.5 bg-white dark:bg-[#111620] border-b border-slate-200 dark:border-[#1E2634]">
          <div className="flex items-center gap-1 overflow-x-auto">
            {TIMEFRAMES.map((tf) => {
              const active = tf.id === timeframe;
              return (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => onSelectTimeframe(tf.id)}
                  className={`px-2 py-1 rounded text-xs font-mono font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#2962FF] text-white'
                      : 'text-slate-600 dark:text-[#8693A6]'
                  }`}
                >
                  {tf.id}
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Chart Viewport */}
        <div
          className="relative flex-1 min-h-0 w-full"
          onContextMenu={(e) => {
            if (activeTool !== 'cursor') {
              e.preventDefault();
              setActiveTool('cursor');
            }
          }}
        >
          {/* Floating OHLCV Legend */}
          <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-wrap items-center gap-x-4 gap-y-1 pr-24">
            {settings.showLegendTitle && (
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-900 dark:text-[#E6ECF5]">
                  {spec.symbol}
                </span>
                <span className="text-xs text-slate-500 dark:text-[#8693A6] hidden sm:inline">
                  {spec.name}
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-[#2B3548]">
                  ·
                </span>
                <span className="text-xs font-mono text-slate-600 dark:text-[#8693A6]">
                  {timeframe}
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-[#2B3548]">
                  ·
                </span>
                <span className="text-xs text-slate-500 dark:text-[#8693A6]">OANDA</span>
              </div>
            )}

            <OhlcvBarValues
              latestCandle={candles[candles.length - 1] ?? null}
              decimals={spec.decimals}
              showOhlcv={settings.showLegendOhlcv}
              showBarChange={settings.showLegendBarChange}
              showVolume={showVolume && settings.showLegendVolume}
              bullColor={settings.bullBodyColor}
              bearColor={settings.bearBodyColor}
              hoverListenerRef={hoverListenerRef}
            />

            {settings.showLegendBidAsk && quote && quote.instrument === instrument && (
              <div className="hidden xl:flex items-center gap-2 text-xs font-mono tabular-nums text-slate-500 dark:text-[#8693A6]">
                <span>
                  Bid{' '}
                  <span style={{ color: settings.bidLineColor }}>
                    {formatPrice(quote.bid, spec.decimals)}
                  </span>
                </span>
                <span>
                  Ask{' '}
                  <span style={{ color: settings.askLineColor }}>
                    {formatPrice(quote.ask, spec.decimals)}
                  </span>
                </span>
                <span>
                  Spread{' '}
                  <span className="text-slate-700 dark:text-[#CBD5E1]">
                    {formatSpreadPips(quote.spreadPips)} pips
                  </span>
                </span>
              </div>
            )}
          </div>

          {/* Lightweight Charts Canvas Engine */}
          <CustomChartCanvas
            ref={setChartRef}
            instrument={instrument}
            timeframe={timeframe}
            candles={candles}
            quote={quote}
            theme={theme}
            showVolume={showVolume}
            showBidAsk={showBidAsk}
            magnetEnabled={magnetEnabled}
            settings={settings}
            drawings={visibleDrawings}
            selectedDrawingId={selectedDrawingId}
            activeTool={activeTool}
            drawingsHidden={drawingsHidden}
            drawingsLocked={drawingsLocked}
            onPlotClick={handlePlotClick}
            onSelectDrawing={setSelectedDrawingId}
            onUpdateDrawing={handleUpdateDrawingPoints}
            onCommitClonedDrawing={handleCommitClonedDrawing}
            onDoubleClickDrawing={(id) => setEditingDrawingId(id)}
            onHoverBar={handleHoverBar}
            onNeedMoreHistory={onLoadMoreHistory}
          />

          {/* Draggable Favorites Floating Quick Toolbar */}
          <FavoritesToolbar
            visible={favoritesBarVisible}
            activeTool={activeTool}
            favoriteTools={favoriteTools}
            onToggleFavoriteTool={handleToggleFavoriteTool}
            onSelectTool={setActiveTool}
            color={drawingColor}
            onChangeColor={handleChangeColor}
            lineWidth={drawingWidth}
            onChangeLineWidth={handleChangeLineWidth}
            hasSelection={selectedDrawingId !== null}
            onDeleteSelected={() => selectedDrawingId && handleDeleteDrawing(selectedDrawingId)}
          />

          {/* Selected Drawing Contextual Floating Toolbar */}
          {activeTool === 'cursor' && (
            <SelectedDrawingBar
              item={selectedItem}
              onUpdate={handleUpdateDrawingPatch}
              onOpenSettings={(id) => setEditingDrawingId(id)}
              onClone={handleCloneDrawing}
              onDelete={handleDeleteDrawing}
            />
          )}

          {/* Interactive Drawing Creation Overlay synced directly with CustomChartCanvas */}
          <DrawingCanvas
            chartApi={chartApi}
            instrument={instrument}
            timeframe={timeframe}
            candles={candles}
            theme={theme}
            activeTool={activeTool}
            selectedId={selectedDrawingId}
            onSelectDrawing={setSelectedDrawingId}
            onAddDrawing={handleAddDrawing}
            onDeleteDrawing={handleDeleteDrawing}
            onCancelTool={() => setActiveTool('cursor')}
            color={drawingColor}
            lineWidth={drawingWidth}
            magnetEnabled={magnetEnabled}
            drawingsLocked={drawingsLocked}
          />

          {/* Historical Scrollback Indicator */}
          {loadingHistory && candles.length > 0 && (
            <div className="pointer-events-none absolute top-3 right-24 z-10 flex items-center gap-1.5 text-xs font-mono text-slate-500 dark:text-[#8693A6] bg-white/85 dark:bg-[#111620]/85 border border-slate-200 dark:border-[#1E2634] px-2.5 py-1 rounded">
              <RefreshCw className="w-3 h-3 animate-spin text-[#2962FF]" />
              <span>Loading history...</span>
            </div>
          )}

          {/* Loading Overlay (scoped to plot area so right price & bottom time axes remain visible) */}
          {loading && !needsSetup && !error && (
            <div
              className={`absolute top-0 left-0 right-[74px] bottom-[26px] z-20 flex items-center justify-center ${
                candles.length > 0
                  ? 'bg-slate-50/55 dark:bg-[#0B0E14]/55'
                  : 'bg-slate-50/75 dark:bg-[#0B0E14]/75'
              }`}
            >
              <svg
                role="status"
                aria-label="Loading chart"
                viewBox="0 0 44 44"
                className="w-11 h-11 animate-spin"
              >
                <circle
                  cx="22"
                  cy="22"
                  r="18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3.5"
                  className="text-slate-200 dark:text-[#1E2634]"
                />
                <path
                  d="M 22 4 A 18 18 0 0 1 40 22"
                  fill="none"
                  stroke="#2962FF"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          )}

          {/* OANDA API Key Setup State */}
          {needsSetup && (
            <div className="absolute inset-0 z-20 flex items-center justify-center p-6 bg-slate-50/90 dark:bg-[#0B0E14]/90 backdrop-blur-xs">
              <div className="max-w-lg w-full bg-white dark:bg-[#111620] border border-slate-200 dark:border-[#1E2634] rounded-lg p-6 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-md bg-[#2962FF]/10 text-[#2962FF] shrink-0">
                    <KeyRound className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-[#E6ECF5]">
                      Connect Your OANDA v20 Account
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-[#8693A6] leading-relaxed">
                      Your OANDA personal access token stays strictly on the server proxy.
                      Add the following environment variables in Secrets (AI Studio) or your
                      Vercel Project Settings to stream live market candles and prices.
                    </p>
                  </div>
                </div>

                <div className="bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#1E2634] rounded-md p-3.5 font-mono text-xs space-y-1.5 text-slate-800 dark:text-[#CBD5E1]">
                  <div>
                    <span className="text-[#2962FF]">OANDA_API_KEY</span>=your_oanda_v20_token
                  </div>
                  <div>
                    <span className="text-[#2962FF]">OANDA_ACCOUNT_ID</span>=101-001-xxxxxxxx-001{' '}
                    <span className="text-slate-400 dark:text-[#64748B]">(optional)</span>
                  </div>
                  <div>
                    <span className="text-[#2962FF]">OANDA_ENV</span>=practice{' '}
                    <span className="text-slate-400 dark:text-[#64748B]">(or live)</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-slate-500 dark:text-[#8693A6]">
                    Instruments: EUR/USD, GBP/USD, USD/JPY, XAU/USD
                  </span>
                  <button
                    type="button"
                    onClick={onRetry}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold bg-[#2962FF] text-white hover:bg-[#1E53E5] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF]"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Check Connection</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* API Error State */}
          {!needsSetup && error && candles.length === 0 && (
            <div className="absolute inset-0 z-20 flex items-center justify-center p-6 bg-slate-50/90 dark:bg-[#0B0E14]/90 backdrop-blur-xs">
              <div className="max-w-md w-full bg-white dark:bg-[#111620] border border-slate-200 dark:border-[#1E2634] rounded-lg p-6 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-md bg-[#F23645]/10 text-[#F23645] shrink-0">
                    <AlertCircle className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-[#E6ECF5]">
                      Market Feed Unavailable
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-[#8693A6]">{error}</p>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={onRetry}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold bg-[#2962FF] text-white hover:bg-[#1E53E5] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF]"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retry</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Date Range Bar (TradingView Style) */}
        <div className="h-8 shrink-0 flex items-center justify-between px-3 bg-white dark:bg-[#0B0E14] border-t border-slate-200 dark:border-[#1E2634] select-none">
          <div className="flex items-center gap-1">
            {(['1D', '5D', '1M', '3M', '6M', 'YTD', '1Y', 'All'] as const).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => handleApplyDateRange(preset)}
                className="px-2 py-0.5 rounded text-[11px] font-medium text-slate-600 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-[#E6ECF5] hover:bg-slate-100 dark:hover:bg-[#1A2232] transition-colors cursor-pointer"
              >
                {preset}
              </button>
            ))}
          </div>
          <UtcClockBadge timezone={settings.timezone} />
        </div>
      </div>

      {/* Per-Object Drawing Properties Modal */}
      <DrawingSettingsModal
        item={editingItem}
        spec={spec}
        onUpdate={handleUpdateDrawingPatch}
        onClone={handleCloneDrawing}
        onDelete={handleDeleteDrawing}
        onClose={() => setEditingDrawingId(null)}
      />
    </div>
  );
}
