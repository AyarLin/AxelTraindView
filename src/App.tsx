import { useCallback, useEffect, useRef, useState } from 'react';
import { ChartSettingsModal } from './components/ChartSettingsModal';
import { ForexChart, type ForexChartHandle } from './components/ForexChart';
import { TopToolbar } from './components/TopToolbar';
import { WatchlistSidebar } from './components/WatchlistSidebar';
import {
  loadChartSettings,
  resolveCtrlMagnetMode,
  saveChartSettings,
  type ChartSettings,
  type MagnetMode,
  type MagnetStrength,
} from './types/settings';
import {
  ApiClientError,
  fetchCandles,
  fetchPricing,
  fetchStatus,
} from './services/oandaClient';
import {
  INSTRUMENT_LIST,
  type CandleBar,
  type InstrumentId,
  type InstrumentQuote,
  type OandaStatusResponse,
  type TimeframeId,
} from './types/forex';

const POLL_INTERVAL_MS = 2000;
const INITIAL_CANDLE_COUNT = 2500;
const HISTORY_PAGE_COUNT = 2000;

function readPref<T extends string>(key: string, fallback: T, valid?: readonly string[]): T {
  try {
    const val = window.localStorage.getItem(key);
    if (val && (!valid || valid.includes(val))) {
      return val as T;
    }
  } catch {
    // Ignore storage access errors
  }
  return fallback;
}

function writePref(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore
  }
}

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    readPref('vantagefx:theme', 'dark', ['dark', 'light'])
  );
  const [selectedInstrument, setSelectedInstrument] = useState<InstrumentId>(() =>
    readPref('vantagefx:instrument', 'EUR_USD', INSTRUMENT_LIST)
  );
  const [selectedTimeframe, setSelectedTimeframe] = useState<TimeframeId>(() =>
    readPref('vantagefx:timeframe', 'H1', ['M1', 'M5', 'M15', 'H1', 'H4', 'D'])
  );
  const [chartSettings, setChartSettings] = useState<ChartSettings>(() => loadChartSettings());
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [watchlistOpen, setWatchlistOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [drawingToolActive, setDrawingToolActive] = useState<boolean>(false);
  const [anchorDragging, setAnchorDragging] = useState<boolean>(false);
  const [drawingHistory, setDrawingHistory] = useState<{ canUndo: boolean; canRedo: boolean }>({
    canUndo: false,
    canRedo: false,
  });
  const [replayActive, setReplayActive] = useState<boolean>(false);
  const [ctrlHeld, setCtrlHeld] = useState<boolean>(false);

  const [status, setStatus] = useState<OandaStatusResponse | null>(null);
  const [candles, setCandles] = useState<CandleBar[]>([]);
  const [quotes, setQuotes] = useState<Partial<Record<InstrumentId, InstrumentQuote>>>({});
  const [loadingCandles, setLoadingCandles] = useState<boolean>(true);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [liveActive, setLiveActive] = useState<boolean>(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);

  const chartRef = useRef<ForexChartHandle | null>(null);
  const statusCheckSeqRef = useRef(0);
  const loadingHistoryRef = useRef(false);
  const hasMoreHistoryRef = useRef(true);
  const earliestCandleTimeRef = useRef<number | null>(null);
  const activeSeriesKeyRef = useRef<string>('');
  const loadedSeriesKeyRef = useRef<string>('');
  const prevInstrumentRef = useRef<InstrumentId>(selectedInstrument);

  // Sync theme class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    writePref('vantagefx:theme', theme);
  }, [theme]);

  useEffect(() => {
    writePref('vantagefx:instrument', selectedInstrument);
  }, [selectedInstrument]);

  useEffect(() => {
    writePref('vantagefx:timeframe', selectedTimeframe);
  }, [selectedTimeframe]);

  useEffect(() => {
    saveChartSettings(chartSettings);
  }, [chartSettings]);

  const toggleVolume = useCallback(() => {
    setChartSettings((prev) => ({ ...prev, showVolume: !prev.showVolume }));
  }, []);

  const toggleBidAsk = useCallback(() => {
    setChartSettings((prev) => ({ ...prev, showBidAsk: !prev.showBidAsk }));
  }, []);

  const toggleMagnet = useCallback(() => {
    setChartSettings((prev) => ({ ...prev, magnetEnabled: !prev.magnetEnabled }));
  }, []);

  const handleSelectMagnetStrength = useCallback((magnetStrength: MagnetStrength) => {
    setChartSettings((prev) => ({ ...prev, magnetStrength, magnetEnabled: true }));
  }, []);

  const handleSelectChartType = useCallback((chartType: ChartSettings['chartType']) => {
    setChartSettings((prev) => ({ ...prev, chartType }));
  }, []);

  // Track Ctrl/Cmd key state (keyboard + pointer sync) for temporary Strong Magnet / Magnet bypass
  useEffect(() => {
    const syncModifier = (held: boolean) => {
      setCtrlHeld((prev) => (prev === held ? prev : held));
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'Control' || e.ctrlKey || e.metaKey) {
        syncModifier(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      syncModifier(e.ctrlKey || e.metaKey);
    };
    const onPointerSync = (e: PointerEvent) => {
      syncModifier(e.ctrlKey || e.metaKey);
    };
    const resetCtrl = () => syncModifier(false);
    const onVisibility = () => {
      if (document.hidden) syncModifier(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointerdown', onPointerSync, true);
    window.addEventListener('pointermove', onPointerSync, true);
    window.addEventListener('blur', resetCtrl);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerdown', onPointerSync, true);
      window.removeEventListener('pointermove', onPointerSync, true);
      window.removeEventListener('blur', resetCtrl);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const baseMagnetMode: MagnetMode = chartSettings.magnetEnabled
    ? chartSettings.magnetStrength
    : 'off';
  const canUseCtrlMagnet = drawingToolActive || anchorDragging;
  const effectiveMagnetMode: MagnetMode = canUseCtrlMagnet
    ? resolveCtrlMagnetMode(baseMagnetMode, ctrlHeld)
    : baseMagnetMode;
  const effectiveMagnetEnabled = effectiveMagnetMode !== 'off';

  const checkServerStatus = useCallback(async (signal?: AbortSignal) => {
    const seq = ++statusCheckSeqRef.current;
    try {
      const nextStatus = await fetchStatus(signal);
      if (seq !== statusCheckSeqRef.current) return nextStatus;
      setStatus(nextStatus);
      if (!nextStatus.configured) {
        setLoadingCandles(false);
        setLiveActive(false);
        setError(null);
      } else if (nextStatus.error) {
        setError(nextStatus.error);
        setLiveActive(false);
      }
      return nextStatus;
    } catch (err) {
      if ((err as Error).name === 'AbortError') return null;
      setStatus({
        configured: false,
        environment: 'practice',
        hasAccountId: false,
        connected: false,
      });
      setLoadingCandles(false);
      return null;
    }
  }, []);

  // Load initial server configuration status
  useEffect(() => {
    const controller = new AbortController();
    void checkServerStatus(controller.signal);
    return () => controller.abort();
  }, [checkServerStatus]);

  // Fetch full historical candles whenever instrument or timeframe changes
  const loadHistoricalCandles = useCallback(
    async (instrument: InstrumentId, timeframe: TimeframeId, signal?: AbortSignal) => {
      if (!status?.configured) return;
      setLoadingCandles(true);
      setError(null);
      try {
        const data = await fetchCandles(instrument, timeframe, INITIAL_CANDLE_COUNT, signal);
        if (signal?.aborted) return;
        loadedSeriesKeyRef.current = `${instrument}:${timeframe}`;
        setCandles(data.candles);
        setLastUpdatedAt(data.fetchedAt);
        setLiveActive(true);
      } catch (err) {
        if (signal?.aborted || (err as Error).name === 'AbortError') return;
        if (err instanceof ApiClientError && err.code === 'NOT_CONFIGURED') {
          setStatus((prev) =>
            prev ? { ...prev, configured: false, connected: false } : null
          );
          setCandles([]);
        } else {
          setError(err instanceof Error ? err.message : 'Unable to load candles.');
          setLiveActive(false);
        }
      } finally {
        if (!signal?.aborted) {
          setLoadingCandles(false);
        }
      }
    },
    [status?.configured]
  );

  useEffect(() => {
    earliestCandleTimeRef.current = candles.length > 0 ? candles[0].time : null;
  }, [candles]);

  useEffect(() => {
    if (!status?.configured) return;
    const controller = new AbortController();
    const seriesKey = `${selectedInstrument}:${selectedTimeframe}`;
    const instrumentChanged = prevInstrumentRef.current !== selectedInstrument;
    prevInstrumentRef.current = selectedInstrument;
    activeSeriesKeyRef.current = seriesKey;
    loadedSeriesKeyRef.current = '';
    hasMoreHistoryRef.current = true;
    loadingHistoryRef.current = false;
    setLoadingHistory(false);
    if (instrumentChanged) {
      setCandles([]);
    }
    void loadHistoricalCandles(selectedInstrument, selectedTimeframe, controller.signal);
    return () => controller.abort();
  }, [selectedInstrument, selectedTimeframe, status?.configured, loadHistoricalCandles]);

  const loadOlderCandles = useCallback(async () => {
    if (
      !status?.configured ||
      loadingHistoryRef.current ||
      !hasMoreHistoryRef.current ||
      earliestCandleTimeRef.current === null
    ) {
      return;
    }

    const requestKey = `${selectedInstrument}:${selectedTimeframe}`;
    const toTime = earliestCandleTimeRef.current;

    loadingHistoryRef.current = true;
    setLoadingHistory(true);

    try {
      const older = await fetchCandles(
        selectedInstrument,
        selectedTimeframe,
        HISTORY_PAGE_COUNT,
        undefined,
        toTime
      );

      if (activeSeriesKeyRef.current !== requestKey) return;

      const olderBars = older.candles.filter((bar) => bar.time < toTime);
      if (olderBars.length === 0) {
        hasMoreHistoryRef.current = false;
        return;
      }

      setCandles((prev) => {
        if (prev.length === 0) return olderBars;
        const map = new Map<number, CandleBar>();
        for (const bar of olderBars) map.set(bar.time, bar);
        for (const bar of prev) map.set(bar.time, bar);
        return Array.from(map.values()).sort((a, b) => a.time - b.time);
      });
    } catch {
      // Ignore transient history scrollback errors
    } finally {
      if (activeSeriesKeyRef.current === requestKey) {
        loadingHistoryRef.current = false;
        setLoadingHistory(false);
      }
    }
  }, [status?.configured, selectedInstrument, selectedTimeframe]);

  // Poll live watchlist quotes & latest 2 candles every 2 seconds
  useEffect(() => {
    if (!status?.configured) return;

    let cancelled = false;
    let timerId: number | null = null;
    let activeController: AbortController | null = null;

    const pollLiveTick = async () => {
      if (cancelled || document.hidden) return;
      activeController?.abort();
      activeController = new AbortController();

      try {
        const [pricingRes, latestCandlesRes] = await Promise.all([
          fetchPricing(INSTRUMENT_LIST, activeController.signal),
          fetchCandles(selectedInstrument, selectedTimeframe, 2, activeController.signal),
        ]);

        if (cancelled) return;

        setQuotes((prev) => ({ ...prev, ...pricingRes.quotes }));
        setLastUpdatedAt(pricingRes.fetchedAt);
        setLiveActive(true);
        setError(null);

        if (
          latestCandlesRes.candles.length > 0 &&
          loadedSeriesKeyRef.current === `${selectedInstrument}:${selectedTimeframe}`
        ) {
          setCandles((prev) => {
            if (prev.length === 0) return prev;
            let next: CandleBar[] | null = null;
            for (const bar of latestCandlesRes.candles) {
              const target = next ?? prev;
              const idx = target.findIndex((c) => c.time === bar.time);
              if (idx >= 0) {
                const existing = target[idx];
                if (
                  existing.open !== bar.open ||
                  existing.high !== bar.high ||
                  existing.low !== bar.low ||
                  existing.close !== bar.close ||
                  existing.volume !== bar.volume
                ) {
                  if (!next) next = [...prev];
                  next[idx] = bar;
                }
              } else if (bar.time > target[target.length - 1].time) {
                if (!next) next = [...prev];
                next.push(bar);
              }
            }
            return next ?? prev;
          });
        }
      } catch (err) {
        if (cancelled || (err as Error).name === 'AbortError') return;
        setLiveActive(false);
        if (err instanceof ApiClientError && err.status === 401) {
          setError(err.message);
        }
      }
    };

    void pollLiveTick();
    timerId = window.setInterval(() => {
      void pollLiveTick();
    }, POLL_INTERVAL_MS);

    const handleVisibility = () => {
      if (!document.hidden) {
        void pollLiveTick();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearInterval(timerId);
      activeController?.abort();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [status?.configured, selectedInstrument, selectedTimeframe]);

  // Keyboard shortcuts (1-4 switch pairs, R reset zoom)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key >= '1' && e.key <= '4') {
        const idx = Number(e.key) - 1;
        if (INSTRUMENT_LIST[idx]) {
          setSelectedInstrument(INSTRUMENT_LIST[idx]);
        }
      } else if (e.key === 'r' || e.key === 'R') {
        chartRef.current?.resetZoom();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleManualRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const nextStatus = await checkServerStatus();
      if (nextStatus?.configured) {
        await Promise.all([
          loadHistoricalCandles(selectedInstrument, selectedTimeframe),
          fetchPricing(INSTRUMENT_LIST).then((res) => {
            setQuotes((prev) => ({ ...prev, ...res.quotes }));
            setLastUpdatedAt(res.fetchedAt);
          }),
        ]);
      }
    } catch {
      // Errors handled inside loaders
    } finally {
      setIsRefreshing(false);
    }
  }, [checkServerStatus, loadHistoricalCandles, selectedInstrument, selectedTimeframe]);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#0B0E14] dark:text-[#E6ECF5]">
      <TopToolbar
        selectedInstrument={selectedInstrument}
        onSelectInstrument={setSelectedInstrument}
        selectedTimeframe={selectedTimeframe}
        onSelectTimeframe={setSelectedTimeframe}
        chartType={chartSettings.chartType}
        onSelectChartType={handleSelectChartType}
        showVolume={chartSettings.showVolume}
        onToggleVolume={toggleVolume}
        showBidAsk={chartSettings.showBidAsk}
        onToggleBidAsk={toggleBidAsk}
        magnetEnabled={effectiveMagnetEnabled}
        onToggleMagnet={toggleMagnet}
        canUndo={drawingHistory.canUndo}
        canRedo={drawingHistory.canRedo}
        onUndo={() => chartRef.current?.undo()}
        onRedo={() => chartRef.current?.redo()}
        onResetZoom={() => chartRef.current?.resetZoom()}
        onManualRefresh={handleManualRefresh}
        isRefreshing={isRefreshing}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        watchlistOpen={watchlistOpen}
        onToggleWatchlist={() => setWatchlistOpen((o) => !o)}
        onOpenSettings={() => setSettingsOpen(true)}
        onCaptureSnapshot={() => chartRef.current?.captureSnapshot() ?? Promise.resolve(null)}
        replayActive={replayActive}
        onToggleReplay={() => chartRef.current?.toggleReplay()}
        status={status}
        liveActive={liveActive}
      />

      <main className="flex-1 flex min-h-0 overflow-hidden relative">
        <ForexChart
          ref={chartRef}
          instrument={selectedInstrument}
          timeframe={selectedTimeframe}
          onSelectTimeframe={setSelectedTimeframe}
          candles={candles}
          quote={quotes[selectedInstrument] ?? null}
          theme={theme}
          showVolume={chartSettings.showVolume}
          showBidAsk={chartSettings.showBidAsk}
          magnetEnabled={effectiveMagnetEnabled}
          magnetMode={effectiveMagnetMode}
          baseMagnetMode={baseMagnetMode}
          magnetStrength={chartSettings.magnetStrength}
          settings={chartSettings}
          onToggleMagnet={toggleMagnet}
          onSelectMagnetStrength={handleSelectMagnetStrength}
          onDrawingToolActiveChange={setDrawingToolActive}
          onAnchorDragChange={setAnchorDragging}
          onHistoryChange={setDrawingHistory}
          onReplayActiveChange={setReplayActive}
          loading={loadingCandles}
          loadingHistory={loadingHistory}
          error={error}
          status={status}
          onRetry={handleManualRefresh}
          onLoadMoreHistory={loadOlderCandles}
        />

        <WatchlistSidebar
          open={watchlistOpen}
          onClose={() => setWatchlistOpen(false)}
          selectedInstrument={selectedInstrument}
          onSelectInstrument={setSelectedInstrument}
          quotes={quotes}
          candleCount={candles.length}
          lastUpdatedAt={lastUpdatedAt}
        />
      </main>

      <ChartSettingsModal
        open={settingsOpen}
        theme={theme}
        settings={chartSettings}
        onChange={setChartSettings}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}
