import { AlertCircle, KeyRound, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  CustomChartCanvas,
  type ChartCoordinateApi,
  type HoveredCandleInfo,
} from '../chart/CustomChartCanvas';
import { findNearestCandleIndex } from '../chart/chartMath';
import {
  isDrawableTool,
  isDrawingVisibleOnTimeframe,
  type DrawableType,
  type DrawingItem,
  type DrawingPoint,
  type DrawingToolType,
  type ToolStylePresetsMap,
} from '../types/drawings';
import {
  DEFAULT_CHART_SETTINGS,
  resolveChartBackground,
  type ChartSettings,
  type ChartTimezone,
  type MagnetMode,
  type MagnetStrength,
} from '../types/settings';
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
  DEFAULT_TOOL_STYLE,
  cloneToolStyle,
  extractStylePatch,
  extractToolStyleFromItem,
  getToolStylePreset,
  loadFavoriteTools,
  loadInstrumentDrawings,
  loadToolStylePresets,
  saveFavoriteTools,
  saveInstrumentDrawings,
  saveToolStylePresets,
} from '../utils/drawingUtils';
import {
  formatPrice,
  formatSignedPct,
  formatSignedPriceDiff,
  formatSpreadPips,
  formatUtcTime,
  formatVolume,
} from '../utils/formatters';
import {
  BarReplayControls,
  type ReplayMode,
  type ReplaySpeed,
} from './BarReplayControls';
import { DrawingCanvas } from './DrawingCanvas';
import { DrawingSettingsModal } from './DrawingSettingsModal';
import { DrawingToolbar } from './DrawingToolbar';
import { FavoritesToolbar } from './FavoritesToolbar';
import { ObjectTreePanel } from './ObjectTreePanel';
import { SelectedDrawingBar } from './SelectedDrawingBar';

export interface ChartSnapshotResult {
  blob: Blob;
  dataUrl: string;
  filename: string;
}

export interface ForexChartHandle {
  resetZoom: () => void;
  undo: () => void;
  redo: () => void;
  captureSnapshot: () => Promise<ChartSnapshotResult | null>;
  toggleReplay: () => void;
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
  isDarkSurface,
  hoverListenerRef,
}: {
  latestCandle: CandleBar | null;
  decimals: number;
  showOhlcv: boolean;
  showBarChange: boolean;
  showVolume: boolean;
  bullColor: string;
  bearColor: string;
  isDarkSurface: boolean;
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

  const mutedClass = isDarkSurface ? 'text-[#8693A6]' : 'text-slate-500';
  const volValueClass = isDarkSurface ? 'text-[#CBD5E1]' : 'text-slate-700';

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-mono tabular-nums">
      {showOhlcv && (
        <>
          <span className={mutedClass}>
            O <span style={{ color: valColor }}>{formatPrice(activeBar.open, decimals)}</span>
          </span>
          <span className={mutedClass}>
            H <span style={{ color: valColor }}>{formatPrice(activeBar.high, decimals)}</span>
          </span>
          <span className={mutedClass}>
            L <span style={{ color: valColor }}>{formatPrice(activeBar.low, decimals)}</span>
          </span>
          <span className={mutedClass}>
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
        <span className={`${mutedClass} hidden sm:inline`}>
          Vol{' '}
          <span className={volValueClass}>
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
  magnetMode?: MagnetMode;
  baseMagnetMode?: MagnetMode;
  magnetStrength?: MagnetStrength;
  settings?: ChartSettings;
  onToggleMagnet: () => void;
  onSelectMagnetStrength?: (strength: MagnetStrength) => void;
  onDrawingToolActiveChange?: (active: boolean) => void;
  onAnchorDragChange?: (dragging: boolean) => void;
  onHistoryChange?: (state: { canUndo: boolean; canRedo: boolean }) => void;
  onReplayActiveChange?: (active: boolean) => void;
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
  magnetMode,
  baseMagnetMode,
  magnetStrength = 'weak',
  settings = DEFAULT_CHART_SETTINGS,
  onToggleMagnet,
  onSelectMagnetStrength,
  onDrawingToolActiveChange,
  onAnchorDragChange,
  onHistoryChange,
  onReplayActiveChange,
  loading,
  loadingHistory = false,
  error,
  status,
  onRetry,
  onLoadMoreHistory,
}: ForexChartProps) {
  const [chartApi, setChartApi] = useState<ChartCoordinateApi | null>(null);
  const chartApiRef = useRef<ChartCoordinateApi | null>(null);
  const chartViewportRef = useRef<HTMLDivElement | null>(null);
  const onLoadMoreHistoryRef = useRef(onLoadMoreHistory);
  onLoadMoreHistoryRef.current = onLoadMoreHistory;

  const [replayMode, setReplayMode] = useState<ReplayMode>('off');
  const [replayEndEpoch, setReplayEndEpoch] = useState<number | null>(null);
  const [replayPlaying, setReplayPlaying] = useState<boolean>(false);
  const [replaySpeed, setReplaySpeed] = useState<ReplaySpeed>(1);
  const [replayHover, setReplayHover] = useState<{
    x: number;
    time: number;
    barIndex: number;
  } | null>(null);
  const replayPickReturnModeRef = useRef<'off' | 'active'>('off');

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
  const [selectedDrawingIds, setSelectedDrawingIds] = useState<string[]>([]);
  const [editingDrawingId, setEditingDrawingId] = useState<string | null>(null);
  const [toolPresets, setToolPresets] = useState<ToolStylePresetsMap>(() => loadToolStylePresets());
  const [stayInDrawingMode, setStayInDrawingMode] = useState<boolean>(false);
  const [drawingsLocked, setDrawingsLocked] = useState<boolean>(false);
  const [drawingsHidden, setDrawingsHidden] = useState<boolean>(false);
  const [favoritesBarVisible, setFavoritesBarVisible] = useState<boolean>(true);
  const [objectTreeOpen, setObjectTreeOpen] = useState<boolean>(false);
  const [favoriteTools, setFavoriteTools] = useState<DrawingToolType[]>(() => loadFavoriteTools());

  const selectedDrawingId =
    selectedDrawingIds.length === 1 ? selectedDrawingIds[0] : (selectedDrawingIds[0] ?? null);

  const setSelectedDrawingId = useCallback(
    (updater: string | null | ((prev: string | null) => string | null)) => {
      setSelectedDrawingIds((prevIds) => {
        const prevSingle = prevIds.length > 0 ? prevIds[0] : null;
        const nextSingle = typeof updater === 'function' ? updater(prevSingle) : updater;
        return nextSingle ? [nextSingle] : [];
      });
    },
    []
  );

  const isDrawingToolActive = activeTool !== 'cursor' && activeTool !== 'eraser';
  useEffect(() => {
    onDrawingToolActiveChange?.(isDrawingToolActive);
  }, [isDrawingToolActive, onDrawingToolActiveChange]);

  const hoverListenerRef = useRef<((bar: HoveredCandleInfo | null) => void) | null>(null);
  const handleHoverBar = useCallback((bar: HoveredCandleInfo | null) => {
    hoverListenerRef.current?.(bar);
  }, []);

  const spec = INSTRUMENTS[instrument];
  const tfSeconds = useMemo(
    () => TIMEFRAMES.find((t) => t.id === timeframe)?.seconds ?? 3600,
    [timeframe]
  );

  // Switch drawings and exit Replay when instrument changes
  useEffect(() => {
    const loaded = loadInstrumentDrawings(instrument);
    setDrawings(loaded);
    undoStackRef.current = [];
    redoStackRef.current = [];
    setHistoryVersion((v) => v + 1);
    setSelectedDrawingIds([]);
    setEditingDrawingId(null);
    setActiveTool('cursor');
    setReplayMode('off');
    setReplayEndEpoch(null);
    setReplayPlaying(false);
    setReplayHover(null);
  }, [instrument]);

  useEffect(() => {
    onReplayActiveChange?.(replayMode !== 'off');
  }, [replayMode, onReplayActiveChange]);

  const replayIndex = useMemo(() => {
    if (replayMode !== 'active' || replayEndEpoch === null || candles.length === 0) {
      return candles.length - 1;
    }
    let idx = 0;
    for (let i = 0; i < candles.length; i++) {
      if (candles[i].time + tfSeconds <= replayEndEpoch) {
        idx = i;
      } else {
        break;
      }
    }
    return Math.max(0, Math.min(candles.length - 1, idx));
  }, [candles, replayEndEpoch, replayMode, tfSeconds]);

  const displayedCandles = useMemo(() => {
    if (replayMode === 'active' && candles.length > 0) {
      return candles.slice(0, replayIndex + 1);
    }
    return candles;
  }, [candles, replayIndex, replayMode]);

  const effectiveShowBidAsk = replayMode === 'active' ? false : showBidAsk;

  useEffect(() => {
    saveInstrumentDrawings(instrument, drawings);
  }, [drawings, instrument]);

  useEffect(() => {
    saveFavoriteTools(favoriteTools);
  }, [favoriteTools]);

  useEffect(() => {
    saveToolStylePresets(toolPresets);
  }, [toolPresets]);

  // Prune selection IDs hidden or deleted on newly switched timeframe
  useEffect(() => {
    if (selectedDrawingIds.length === 0) return;
    const filtered = selectedDrawingIds.filter((id) => {
      const item = drawings.find((d) => d.id === id);
      return Boolean(item && isDrawingVisibleOnTimeframe(item, timeframe));
    });
    if (filtered.length !== selectedDrawingIds.length) {
      setSelectedDrawingIds(filtered);
    }
  }, [timeframe, drawings, selectedDrawingIds]);

  const visibleDrawings = useMemo(
    () => drawings.filter((d) => isDrawingVisibleOnTimeframe(d, timeframe)),
    [drawings, timeframe]
  );

  const selectedItems = useMemo(() => {
    if (selectedDrawingIds.length === 0) return [];
    const set = new Set(selectedDrawingIds);
    return visibleDrawings.filter((d) => set.has(d.id));
  }, [visibleDrawings, selectedDrawingIds]);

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
    setSelectedDrawingIds((cur) => cur.filter((id) => prev.some((d) => d.id === id)));
    setHistoryVersion((v) => v + 1);
  }, []);

  const handleRedo = useCallback(() => {
    if (redoStackRef.current.length === 0) return;
    const next = redoStackRef.current[redoStackRef.current.length - 1];
    redoStackRef.current = redoStackRef.current.slice(0, -1);
    undoStackRef.current = [...undoStackRef.current, drawingsRef.current];
    setDrawings(next);
    setSelectedDrawingIds((cur) => cur.filter((id) => next.some((d) => d.id === id)));
    setHistoryVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    onHistoryChange?.({
      canUndo: undoStackRef.current.length > 0,
      canRedo: redoStackRef.current.length > 0,
    });
  }, [drawings, instrument, onHistoryChange]);

  const handleAddDrawing = useCallback(
    (item: DrawingItem) => {
      commitDrawings((prev) => [...prev, item]);
      setSelectedDrawingIds([item.id]);
      if (!stayInDrawingMode && activeTool !== 'brush') {
        setActiveTool('cursor');
      }
    },
    [commitDrawings, stayInDrawingMode, activeTool]
  );

  const handleCommitClonedDrawing = useCallback(
    (item: DrawingItem) => {
      commitDrawings((prev) => [...prev, item]);
      setSelectedDrawingIds([item.id]);
    },
    [commitDrawings]
  );

  const handleUpdateDrawingPoints = useCallback(
    (id: string, points: DrawingPoint[]) => {
      commitDrawings((prev) => prev.map((d) => (d.id === id ? { ...d, points } : d)));
    },
    [commitDrawings]
  );

  const handleUpdateDrawingsPointsBatch = useCallback(
    (updates: Array<{ id: string; points: DrawingPoint[] }>) => {
      if (updates.length === 0) return;
      const map = new Map(updates.map((u) => [u.id, u.points]));
      commitDrawings((prev) =>
        prev.map((d) => {
          const nextPts = map.get(d.id);
          return nextPts ? { ...d, points: nextPts } : d;
        })
      );
    },
    [commitDrawings]
  );

  const syncToolPresetsFromPatch = useCallback(
    (updatedItems: DrawingItem[], patch: Partial<DrawingItem>) => {
      const stylePatch = extractStylePatch(patch);
      if (!stylePatch || updatedItems.length === 0) return;
      setToolPresets((prev) => {
        const next: ToolStylePresetsMap = { ...prev };
        if (updatedItems.length === 1) {
          const item = updatedItems[0];
          next[item.type] = extractToolStyleFromItem(item);
        } else {
          const touchedTypes = new Set<DrawableType>();
          for (const item of updatedItems) {
            if (touchedTypes.has(item.type)) continue;
            touchedTypes.add(item.type);
            const current = getToolStylePreset(prev, item.type);
            next[item.type] = cloneToolStyle({ ...current, ...stylePatch });
          }
        }
        return next;
      });
    },
    []
  );

  const handleUpdateDrawingPatch = useCallback(
    (id: string, patch: Partial<DrawingItem>) => {
      const target = drawingsRef.current.find((d) => d.id === id);
      commitDrawings((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
      if (target) {
        syncToolPresetsFromPatch([{ ...target, ...patch }], patch);
      }
    },
    [commitDrawings, syncToolPresetsFromPatch]
  );

  const handleUpdateDrawingsPatchBatch = useCallback(
    (ids: string[], patch: Partial<DrawingItem>) => {
      if (ids.length === 0) return;
      const set = new Set(ids);
      const updatedItems = drawingsRef.current
        .filter((d) => set.has(d.id))
        .map((d) => ({ ...d, ...patch }));
      commitDrawings((prev) => prev.map((d) => (set.has(d.id) ? { ...d, ...patch } : d)));
      syncToolPresetsFromPatch(updatedItems, patch);
    },
    [commitDrawings, syncToolPresetsFromPatch]
  );

  const handleCloneDrawings = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const set = new Set(ids);
      const sources = drawingsRef.current.filter((d) => set.has(d.id));
      if (sources.length === 0) return;
      const dtOffset = tfSeconds * 4;
      const dpOffset = spec.minMove * 25;
      const now = Date.now();
      const clonedList: DrawingItem[] = sources.map((source, idx) => ({
        ...source,
        id: `drawing_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        locked: false,
        name: source.name ? `${source.name} (copy)` : undefined,
        points: source.points.map((p) => ({
          time: p.time + dtOffset,
          price: source.type === 'vertical' ? p.price : p.price - dpOffset,
        })),
      }));
      commitDrawings((prev) => [...prev, ...clonedList]);
      setSelectedDrawingIds(clonedList.map((c) => c.id));
    },
    [commitDrawings, spec.minMove, tfSeconds]
  );

  const handleCloneDrawing = useCallback(
    (id: string) => {
      handleCloneDrawings([id]);
    },
    [handleCloneDrawings]
  );

  const handleDeleteDrawings = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const deleteSet = new Set(
        drawingsRef.current.filter((d) => ids.includes(d.id) && !d.locked).map((d) => d.id)
      );
      if (deleteSet.size === 0) return;
      commitDrawings((prev) => prev.filter((d) => !deleteSet.has(d.id)));
      setSelectedDrawingIds((cur) => cur.filter((id) => !deleteSet.has(id)));
      setEditingDrawingId((cur) => (cur && deleteSet.has(cur) ? null : cur));
    },
    [commitDrawings]
  );

  const handleDeleteDrawing = useCallback(
    (id: string) => {
      handleDeleteDrawings([id]);
    },
    [handleDeleteDrawings]
  );

  const activeToolStyle = useMemo(
    () => (isDrawableTool(activeTool) ? getToolStylePreset(toolPresets, activeTool) : null),
    [activeTool, toolPresets]
  );

  const handleRemoveSelectedOrAll = useCallback(() => {
    if (selectedDrawingIds.length > 0) {
      handleDeleteDrawings(selectedDrawingIds);
    } else {
      commitDrawings((prev) => prev.filter((d) => d.locked));
    }
  }, [selectedDrawingIds, handleDeleteDrawings, commitDrawings]);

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
      } else if (key === 'd' && selectedDrawingIds.length > 0) {
        e.preventDefault();
        handleCloneDrawings(selectedDrawingIds);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, handleCloneDrawings, selectedDrawingIds]);

  const handleResetZoom = useCallback(() => {
    chartApiRef.current?.resetZoom();
  }, []);

  const handlePlotClick = useCallback(() => {
    setSelectedDrawingIds([]);
  }, []);

  const handleStepForward = useCallback(() => {
    if (replayMode !== 'active' || candles.length === 0) return;
    if (replayIndex >= candles.length - 1) {
      setReplayPlaying(false);
      return;
    }
    const nextIdx = replayIndex + 1;
    setReplayEndEpoch(candles[nextIdx].time + tfSeconds);
    if (nextIdx >= candles.length - 1) {
      setReplayPlaying(false);
    }
  }, [candles, replayIndex, replayMode, tfSeconds]);

  const handleStepBackward = useCallback(() => {
    if (replayMode !== 'active' || candles.length === 0) return;
    setReplayPlaying(false);
    const prevIdx = Math.max(0, replayIndex - 1);
    setReplayEndEpoch(candles[prevIdx].time + tfSeconds);
  }, [candles, replayIndex, replayMode, tfSeconds]);

  const handleToggleReplay = useCallback(() => {
    if (replayMode === 'off') {
      if (candles.length < 2) return;
      replayPickReturnModeRef.current = 'off';
      setActiveTool('cursor');
      setSelectedDrawingIds([]);
      setReplayPlaying(false);
      setReplayHover(null);
      setReplayMode('picking');
    } else {
      setReplayMode('off');
      setReplayEndEpoch(null);
      setReplayPlaying(false);
      setReplayHover(null);
    }
  }, [candles.length, replayMode]);

  const handleStartReplayPicking = useCallback(() => {
    replayPickReturnModeRef.current = replayMode === 'active' ? 'active' : 'off';
    setActiveTool('cursor');
    setSelectedDrawingIds([]);
    setReplayPlaying(false);
    setReplayHover(null);
    setReplayMode('picking');
  }, [replayMode]);

  const handleCancelReplayPicking = useCallback(() => {
    setReplayHover(null);
    if (replayPickReturnModeRef.current === 'active' && replayEndEpoch !== null) {
      setReplayMode('active');
    } else {
      setReplayMode('off');
      setReplayEndEpoch(null);
    }
  }, [replayEndEpoch]);

  const handleExitReplay = useCallback(() => {
    setReplayMode('off');
    setReplayEndEpoch(null);
    setReplayPlaying(false);
    setReplayHover(null);
  }, []);

  // Playback auto-step loop during active Bar Replay
  useEffect(() => {
    if (replayMode !== 'active' || !replayPlaying || candles.length === 0) return;
    if (replayIndex >= candles.length - 1) {
      setReplayPlaying(false);
      return;
    }
    const intervalMs = Math.max(80, Math.round(1000 / replaySpeed));
    const id = window.setInterval(() => {
      setReplayEndEpoch((prevEpoch) => {
        if (prevEpoch === null || candles.length === 0) return prevEpoch;
        let cur = 0;
        for (let i = 0; i < candles.length; i++) {
          if (candles[i].time + tfSeconds <= prevEpoch) cur = i;
          else break;
        }
        const nextIdx = cur + 1;
        if (nextIdx >= candles.length - 1) {
          setReplayPlaying(false);
          return candles[candles.length - 1].time + tfSeconds;
        }
        return candles[nextIdx].time + tfSeconds;
      });
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [candles, replayIndex, replayMode, replayPlaying, replaySpeed, tfSeconds]);

  // Cut-point hover & click listener when picking a Bar Replay start bar
  useEffect(() => {
    if (replayMode !== 'picking') {
      setReplayHover(null);
      return;
    }
    const container = chartViewportRef.current;
    if (!container || candles.length === 0) return;

    let downPos: { x: number; y: number; inPlot: boolean } | null = null;

    const resolveBarAtClientX = (clientX: number, clientY: number) => {
      const api = chartApiRef.current;
      if (!api) return null;
      const rect = container.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const plotW = rect.width - 74;
      const plotH = rect.height - 26;
      if (x < 0 || x > plotW || y < 0 || y > plotH) return null;
      const t = api.coordinateToTime(x);
      if (t === null) return null;
      const idx = findNearestCandleIndex(candles, t);
      const bar = candles[idx];
      if (!bar) return null;
      const snapX = api.timeToCoordinate(bar.time) ?? x;
      return { x: snapX, time: bar.time, barIndex: idx };
    };

    const onPointerMove = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="region"], button')) {
        setReplayHover(null);
        return;
      }
      const hit = resolveBarAtClientX(e.clientX, e.clientY);
      setReplayHover(hit);
    };

    const onPointerLeave = () => {
      setReplayHover(null);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) {
        downPos = null;
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="region"], button')) {
        downPos = null;
        return;
      }
      const rect = container.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const inPlot = x >= 0 && x <= rect.width - 74 && y >= 0 && y <= rect.height - 26;
      downPos = { x: e.clientX, y: e.clientY, inPlot };
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!downPos || !downPos.inPlot || e.button !== 0) {
        downPos = null;
        return;
      }
      const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      downPos = null;
      if (dist >= 5) return;

      const hit = resolveBarAtClientX(e.clientX, e.clientY);
      if (!hit) return;
      const bar = candles[hit.barIndex];
      if (!bar) return;

      setReplayEndEpoch(bar.time + tfSeconds);
      setReplayPlaying(false);
      setReplayHover(null);
      setReplayMode('active');
    };

    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerleave', onPointerLeave);
    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointerup', onPointerUp);
    return () => {
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', onPointerLeave);
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointerup', onPointerUp);
    };
  }, [candles, replayMode, tfSeconds]);

  // Keyboard shortcuts during Bar Replay (Space play/pause, Shift+Left/Right step, Esc cancel pick)
  useEffect(() => {
    if (replayMode === 'off') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (replayMode === 'picking' && e.key === 'Escape') {
        e.preventDefault();
        handleCancelReplayPicking();
        return;
      }
      if (replayMode === 'active') {
        if (e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          if (replayIndex < candles.length - 1 || replayPlaying) {
            setReplayPlaying((p) => !p);
          }
        } else if (e.shiftKey && e.key === 'ArrowRight') {
          e.preventDefault();
          handleStepForward();
        } else if (e.shiftKey && e.key === 'ArrowLeft') {
          e.preventDefault();
          handleStepBackward();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    candles.length,
    handleCancelReplayPicking,
    handleStepBackward,
    handleStepForward,
    replayIndex,
    replayMode,
    replayPlaying,
  ]);

  const handleApplyDateRange = (preset: '1D' | '5D' | '1M' | '3M' | '6M' | 'YTD' | '1Y' | 'All') => {
    if (!chartApiRef.current || displayedCandles.length === 0) return;
    const firstTime = displayedCandles[0].time;
    const lastTime = displayedCandles[displayedCandles.length - 1].time;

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

  const needsSetup = status !== null && !status.configured;
  const chartBg = useMemo(() => resolveChartBackground(settings, theme), [settings, theme]);

  const handleCaptureSnapshot = useCallback(async (): Promise<ChartSnapshotResult | null> => {
    const srcCanvas = chartApiRef.current?.takeScreenshot();
    if (!srcCanvas || srcCanvas.width === 0 || srcCanvas.height === 0) return null;

    const out = document.createElement('canvas');
    out.width = srcCanvas.width;
    out.height = srcCanvas.height;
    const ctx = out.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(srcCanvas, 0, 0);

    const viewW = chartViewportRef.current?.clientWidth || srcCanvas.width;
    const dpr = Math.max(1, srcCanvas.width / Math.max(1, viewW));

    ctx.save();
    ctx.scale(dpr, dpr);

    const primaryText = chartBg.isDarkSurface ? '#E6ECF5' : '#0F172A';
    const mutedText = chartBg.isDarkSurface ? '#8693A6' : '#64748B';
    const sepText = chartBg.isDarkSurface ? '#3B4659' : '#CBD5E1';

    let cursorX = 14;
    let cursorY = 18;
    const maxLineX = Math.max(240, viewW - 90);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    if (settings.showLegendTitle) {
      ctx.font = '600 13px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillStyle = primaryText;
      ctx.fillText(spec.symbol, cursorX, cursorY);
      cursorX += ctx.measureText(spec.symbol).width + 8;

      ctx.font = '400 12px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillStyle = sepText;
      ctx.fillText('·', cursorX, cursorY);
      cursorX += 10;

      ctx.font = '500 12px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = mutedText;
      ctx.fillText(timeframe, cursorX, cursorY);
      cursorX += ctx.measureText(timeframe).width + 8;

      ctx.fillStyle = sepText;
      ctx.fillText('·', cursorX, cursorY);
      cursorX += 10;

      ctx.font = '400 12px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillStyle = mutedText;
      ctx.fillText('OANDA', cursorX, cursorY);
      cursorX += ctx.measureText('OANDA').width + 16;
    }

    const latestBar = displayedCandles[displayedCandles.length - 1] ?? null;
    if (latestBar && (settings.showLegendOhlcv || settings.showLegendBarChange)) {
      const delta = latestBar.close - latestBar.open;
      const deltaPct =
        latestBar.open > 0 ? ((latestBar.close - latestBar.open) / latestBar.open) * 100 : null;
      const valColor = delta >= 0 ? settings.bullBodyColor : settings.bearBodyColor;

      if (cursorX > maxLineX - 240) {
        cursorX = 14;
        cursorY += 18;
      }

      ctx.font = '400 11.5px "JetBrains Mono", ui-monospace, monospace';
      if (settings.showLegendOhlcv) {
        const parts: [string, string][] = [
          ['O ', formatPrice(latestBar.open, spec.decimals)],
          ['H ', formatPrice(latestBar.high, spec.decimals)],
          ['L ', formatPrice(latestBar.low, spec.decimals)],
          ['C ', formatPrice(latestBar.close, spec.decimals)],
        ];
        for (const [label, val] of parts) {
          ctx.fillStyle = mutedText;
          ctx.fillText(label, cursorX, cursorY);
          cursorX += ctx.measureText(label).width;
          ctx.fillStyle = valColor;
          ctx.fillText(val, cursorX, cursorY);
          cursorX += ctx.measureText(val).width + 10;
        }
      }

      if (settings.showLegendBarChange) {
        const changeText = `${formatSignedPriceDiff(delta, spec.decimals)} (${formatSignedPct(deltaPct)})`;
        ctx.fillStyle = valColor;
        ctx.fillText(changeText, cursorX, cursorY);
      }
    }

    ctx.restore();

    const dataUrl = out.toDataURL('image/png');
    const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, 'image/png'));
    if (!blob) return null;

    const now = new Date();
    const stamp = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(
      now.getUTCDate()
    ).padStart(2, '0')}_${String(now.getUTCHours()).padStart(2, '0')}-${String(
      now.getUTCMinutes()
    ).padStart(2, '0')}-${String(now.getUTCSeconds()).padStart(2, '0')}`;
    const filename = `${spec.symbol.replace('/', '')}_${timeframe}_${stamp}.png`;

    return { blob, dataUrl, filename };
  }, [chartBg.isDarkSurface, displayedCandles, settings, spec, timeframe]);

  useImperativeHandle(
    ref,
    () => ({
      resetZoom: handleResetZoom,
      undo: handleUndo,
      redo: handleRedo,
      captureSnapshot: handleCaptureSnapshot,
      toggleReplay: handleToggleReplay,
    }),
    [handleResetZoom, handleUndo, handleRedo, handleCaptureSnapshot, handleToggleReplay]
  );

  return (
    <div className="flex-1 flex min-w-0 min-h-0 relative bg-slate-50 dark:bg-[#0B0E14]">
      {/* Docked Left Drawing Toolbar Rail */}
      <DrawingToolbar
        activeTool={activeTool}
        onSelectTool={setActiveTool}
        favoriteTools={favoriteTools}
        onToggleFavoriteTool={handleToggleFavoriteTool}
        magnetEnabled={magnetEnabled}
        magnetMode={magnetMode}
        magnetStrength={magnetStrength}
        onToggleMagnet={onToggleMagnet}
        onSelectMagnetStrength={onSelectMagnetStrength}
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
        hasSelection={selectedDrawingIds.length > 0}
        drawingCount={drawings.length}
      />

      {/* Object Tree / Layers Panel */}
      <ObjectTreePanel
        open={objectTreeOpen}
        onClose={() => setObjectTreeOpen(false)}
        drawings={drawings}
        selectedIds={selectedDrawingIds}
        spec={spec}
        onSelect={(id, additive) => {
          setActiveTool('cursor');
          if (additive) {
            setSelectedDrawingIds((prev) =>
              prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
            );
          } else {
            setSelectedDrawingIds([id]);
          }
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
          ref={chartViewportRef}
          className="relative flex-1 min-h-0 w-full"
          style={{
            background:
              chartBg.mode === 'gradient'
                ? `linear-gradient(to bottom, ${chartBg.primaryColor}, ${chartBg.bottomColor})`
                : chartBg.primaryColor,
          }}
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
                <span
                  className={`text-sm font-semibold ${
                    chartBg.isDarkSurface ? 'text-[#E6ECF5]' : 'text-slate-900'
                  }`}
                >
                  {spec.symbol}
                </span>
                <span
                  className={`text-xs hidden sm:inline ${
                    chartBg.isDarkSurface ? 'text-[#8693A6]' : 'text-slate-500'
                  }`}
                >
                  {spec.name}
                </span>
                <span
                  aria-hidden="true"
                  className={chartBg.isDarkSurface ? 'text-[#2B3548]' : 'text-slate-300'}
                >
                  ·
                </span>
                <span
                  className={`text-xs font-mono ${
                    chartBg.isDarkSurface ? 'text-[#8693A6]' : 'text-slate-600'
                  }`}
                >
                  {timeframe}
                </span>
                <span
                  aria-hidden="true"
                  className={chartBg.isDarkSurface ? 'text-[#2B3548]' : 'text-slate-300'}
                >
                  ·
                </span>
                <span
                  className={`text-xs ${
                    chartBg.isDarkSurface ? 'text-[#8693A6]' : 'text-slate-500'
                  }`}
                >
                  OANDA
                </span>
              </div>
            )}

            <OhlcvBarValues
              latestCandle={displayedCandles[displayedCandles.length - 1] ?? null}
              decimals={spec.decimals}
              showOhlcv={settings.showLegendOhlcv}
              showBarChange={settings.showLegendBarChange}
              showVolume={showVolume && settings.showLegendVolume}
              bullColor={settings.bullBodyColor}
              bearColor={settings.bearBodyColor}
              isDarkSurface={chartBg.isDarkSurface}
              hoverListenerRef={hoverListenerRef}
            />

            {effectiveShowBidAsk && settings.showLegendBidAsk && quote && quote.instrument === instrument && (
              <div
                className={`hidden xl:flex items-center gap-2 text-xs font-mono tabular-nums ${
                  chartBg.isDarkSurface ? 'text-[#8693A6]' : 'text-slate-500'
                }`}
              >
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
                  <span className={chartBg.isDarkSurface ? 'text-[#CBD5E1]' : 'text-slate-700'}>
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
            candles={displayedCandles}
            quote={quote}
            theme={theme}
            showVolume={showVolume}
            showBidAsk={effectiveShowBidAsk}
            magnetEnabled={magnetEnabled}
            magnetMode={magnetMode}
            baseMagnetMode={baseMagnetMode}
            settings={settings}
            drawings={visibleDrawings}
            selectedDrawingId={selectedDrawingId}
            selectedDrawingIds={selectedDrawingIds}
            activeTool={activeTool}
            drawingsHidden={drawingsHidden}
            drawingsLocked={drawingsLocked}
            replayPicking={replayMode === 'picking'}
            onPlotClick={handlePlotClick}
            onSelectDrawing={setSelectedDrawingId}
            onSelectDrawings={setSelectedDrawingIds}
            onUpdateDrawing={handleUpdateDrawingPoints}
            onUpdateDrawings={handleUpdateDrawingsPointsBatch}
            onCommitClonedDrawing={handleCommitClonedDrawing}
            onDoubleClickDrawing={(id) => setEditingDrawingId(id)}
            onAnchorDragChange={onAnchorDragChange}
            onHoverBar={handleHoverBar}
            onNeedMoreHistory={onLoadMoreHistory}
          />

          {/* Bar Replay Cut-Point Preview Overlay */}
          {replayMode === 'picking' && replayHover && (
            <div className="pointer-events-none absolute top-0 left-0 right-[74px] bottom-[26px] z-10 overflow-hidden">
              <div
                className="absolute top-0 bottom-0 right-0 bg-[#2962FF]/10"
                style={{ left: Math.max(0, replayHover.x) }}
              />
              <div
                className="absolute top-0 bottom-0 w-0 border-l-[1.5px] border-dashed border-[#2962FF]"
                style={{ left: Math.max(0, replayHover.x) }}
              />
              <div
                className="absolute bottom-2 -translate-x-1/2 px-2 py-0.5 rounded bg-[#2962FF] text-white text-[10px] font-mono tabular-nums whitespace-nowrap shadow"
                style={{ left: Math.max(46, replayHover.x) }}
              >
                {formatUtcTime(replayHover.time, settings.timezone)}
              </div>
            </div>
          )}

          {/* Floating Bar Replay Controls */}
          <BarReplayControls
            mode={replayMode}
            isPlaying={replayPlaying}
            speed={replaySpeed}
            currentIndex={replayIndex}
            totalBars={candles.length}
            currentBarTime={displayedCandles[displayedCandles.length - 1]?.time ?? null}
            timezone={settings.timezone}
            onStartPicking={handleStartReplayPicking}
            onCancelPicking={handleCancelReplayPicking}
            onTogglePlay={() => setReplayPlaying((p) => !p)}
            onStepBackward={handleStepBackward}
            onStepForward={handleStepForward}
            onChangeSpeed={setReplaySpeed}
            onExitReplay={handleExitReplay}
          />

          {/* Draggable Favorites Floating Quick Toolbar */}
          <FavoritesToolbar
            visible={favoritesBarVisible}
            activeTool={activeTool}
            favoriteTools={favoriteTools}
            onSelectTool={setActiveTool}
          />

          {/* Selected Drawing Contextual Floating Toolbar */}
          {activeTool === 'cursor' && replayMode !== 'picking' && (
            <SelectedDrawingBar
              items={selectedItems}
              onUpdate={handleUpdateDrawingsPatchBatch}
              onOpenSettings={(id) => setEditingDrawingId(id)}
              onClone={handleCloneDrawings}
              onDelete={handleDeleteDrawings}
            />
          )}

          {/* Interactive Drawing Creation Overlay synced directly with CustomChartCanvas */}
          <DrawingCanvas
            chartApi={chartApi}
            instrument={instrument}
            timeframe={timeframe}
            candles={displayedCandles}
            theme={chartBg.isDarkSurface ? 'dark' : 'light'}
            chartBgColor={chartBg.primaryColor}
            activeTool={activeTool}
            selectedId={selectedDrawingId}
            selectedIds={selectedDrawingIds}
            onSelectDrawing={setSelectedDrawingId}
            onSelectDrawings={setSelectedDrawingIds}
            onAddDrawing={handleAddDrawing}
            onDeleteDrawing={handleDeleteDrawing}
            onDeleteDrawings={handleDeleteDrawings}
            onCancelTool={() => setActiveTool('cursor')}
            color={activeToolStyle?.color ?? DEFAULT_TOOL_STYLE.color}
            lineWidth={activeToolStyle?.lineWidth ?? DEFAULT_TOOL_STYLE.lineWidth}
            toolStyle={activeToolStyle ?? DEFAULT_TOOL_STYLE}
            magnetEnabled={magnetEnabled}
            magnetMode={magnetMode}
            baseMagnetMode={baseMagnetMode}
            drawingsLocked={drawingsLocked}
            chartType={settings.chartType}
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
