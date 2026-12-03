import {
  Activity,
  BarChart2,
  ChevronDown,
  Crosshair,
  Maximize2,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
  Settings,
  Sun,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  INSTRUMENT_LIST,
  INSTRUMENTS,
  TIMEFRAMES,
  type InstrumentId,
  type OandaStatusResponse,
  type TimeframeId,
} from '../types/forex';
import type { ChartType } from '../types/settings';

interface TopToolbarProps {
  selectedInstrument: InstrumentId;
  onSelectInstrument: (id: InstrumentId) => void;
  selectedTimeframe: TimeframeId;
  onSelectTimeframe: (tf: TimeframeId) => void;
  chartType: ChartType;
  onSelectChartType: (type: ChartType) => void;
  showVolume: boolean;
  onToggleVolume: () => void;
  showBidAsk: boolean;
  onToggleBidAsk: () => void;
  magnetEnabled: boolean;
  onToggleMagnet: () => void;
  onResetZoom: () => void;
  onManualRefresh: () => void;
  isRefreshing: boolean;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  watchlistOpen: boolean;
  onToggleWatchlist: () => void;
  onOpenSettings: () => void;
  status: OandaStatusResponse | null;
  liveActive: boolean;
}

function ChartTypeIcon({ type }: { type: ChartType }) {
  if (type === 'line') {
    return (
      <svg width="16" height="16" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <path
          d="M2.5 13L6.5 8.5L10.25 11.25L15.5 4.75"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path d="M5.5 2.5V5M5.5 11.5V15.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
      <rect x="4" y="5" width="3" height="6.5" rx="0.6" stroke="currentColor" strokeWidth="1.35" />
      <path d="M12.5 3.5V6.5M12.5 13V15.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
      <rect x="11" y="6.5" width="3" height="6.5" rx="0.6" fill="currentColor" />
    </svg>
  );
}

export function TopToolbar({
  selectedInstrument,
  onSelectInstrument,
  selectedTimeframe,
  onSelectTimeframe,
  chartType,
  onSelectChartType,
  showVolume,
  onToggleVolume,
  showBidAsk,
  onToggleBidAsk,
  magnetEnabled,
  onToggleMagnet,
  onResetZoom,
  onManualRefresh,
  isRefreshing,
  theme,
  onToggleTheme,
  watchlistOpen,
  onToggleWatchlist,
  onOpenSettings,
  status,
  liveActive,
}: TopToolbarProps) {
  const isConfigured = status?.configured ?? false;
  const isConnected = Boolean(status?.connected && liveActive);
  const [chartTypeMenuOpen, setChartTypeMenuOpen] = useState(false);
  const chartTypeMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!chartTypeMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (chartTypeMenuRef.current && !chartTypeMenuRef.current.contains(e.target as Node)) {
        setChartTypeMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setChartTypeMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [chartTypeMenuOpen]);

  return (
    <header className="h-12 shrink-0 flex items-center justify-between gap-4 px-3 sm:px-4 bg-white dark:bg-[#111620] border-b border-slate-200 dark:border-[#1E2634] select-none">
      {/* Left: Brand + Instrument quick switcher */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="text-[#2962FF] shrink-0"
          >
            <rect
              x="2.5"
              y="2.5"
              width="19"
              height="19"
              rx="4"
              stroke="currentColor"
              strokeWidth="1.75"
            />
            <path
              d="M7 15.5V10.5M12 16.5V7.5M17 13.5V9.5"
              stroke="currentColor"
              strokeWidth="1.85"
              strokeLinecap="round"
            />
          </svg>
          <span className="text-[15px] font-bold tracking-tight text-slate-900 dark:text-[#E6ECF5] whitespace-nowrap shrink-0">
            VantageFX
          </span>
        </div>

        <div className="h-5 w-px bg-slate-200 dark:bg-[#1E2634] shrink-0 hidden sm:block" />

        {/* Instrument Tabs */}
        <div
          className="flex items-center gap-1 overflow-x-auto no-scrollbar"
          role="tablist"
          aria-label="Instruments"
        >
          {INSTRUMENT_LIST.map((id) => {
            const spec = INSTRUMENTS[id];
            const active = id === selectedInstrument;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectInstrument(id)}
                className={`px-2.5 py-1 rounded text-xs font-semibold font-mono tracking-tight transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF] ${
                  active
                    ? 'bg-[#2962FF]/12 text-[#2962FF] dark:bg-[#2962FF]/20 dark:text-[#6694FF]'
                    : 'text-slate-600 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-[#E6ECF5] hover:bg-slate-100 dark:hover:bg-[#18202E]'
                }`}
              >
                {spec.symbol}
              </button>
            );
          })}
        </div>

        <div className="h-5 w-px bg-slate-200 dark:bg-[#1E2634] shrink-0 hidden md:block" />

        {/* Timeframe Selector */}
        <div
          className="hidden md:flex items-center gap-0.5 bg-slate-100 dark:bg-[#0B0E14] p-0.5 rounded border border-slate-200 dark:border-[#1E2634]"
          role="group"
          aria-label="Timeframe"
        >
          {TIMEFRAMES.map((tf) => {
            const active = tf.id === selectedTimeframe;
            return (
              <button
                key={tf.id}
                type="button"
                onClick={() => onSelectTimeframe(tf.id)}
                className={`px-2 py-1 rounded-sm text-xs font-mono font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF] ${
                  active
                    ? 'bg-[#2962FF] text-white shadow-xs'
                    : 'text-slate-600 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-[#E6ECF5]'
                }`}
              >
                {tf.id}
              </button>
            );
          })}
        </div>

        <div className="h-5 w-px bg-slate-200 dark:bg-[#1E2634] shrink-0" />

        {/* Chart Type Selector (Candles / Line) */}
        <div ref={chartTypeMenuRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setChartTypeMenuOpen((v) => !v)}
            title="Chart type"
            aria-label="Chart type"
            aria-expanded={chartTypeMenuOpen}
            aria-haspopup="menu"
            className={`flex items-center gap-1 px-2 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF] ${
              chartTypeMenuOpen
                ? 'bg-slate-100 dark:bg-[#1A2232] text-slate-900 dark:text-[#E6ECF5]'
                : 'text-slate-700 dark:text-[#CBD5E1] hover:text-slate-900 dark:hover:text-[#E6ECF5] hover:bg-slate-100 dark:hover:bg-[#18202E]'
            }`}
          >
            <ChartTypeIcon type={chartType} />
            <span className="hidden xl:inline">
              {chartType === 'line' ? 'Line' : 'Candles'}
            </span>
            <ChevronDown className="w-3 h-3 opacity-70" />
          </button>

          {chartTypeMenuOpen && (
            <div
              role="menu"
              aria-label="Chart type options"
              className="absolute left-0 top-full mt-1.5 w-36 py-1 rounded-md bg-white dark:bg-[#161B26] border border-slate-200 dark:border-[#262E3D] shadow-xl z-50"
            >
              {(
                [
                  { id: 'candles', label: 'Candles' },
                  { id: 'line', label: 'Line' },
                ] as { id: ChartType; label: string }[]
              ).map((opt) => {
                const active = chartType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => {
                      onSelectChartType(opt.id);
                      setChartTypeMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-xs font-medium text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#2962FF]/12 text-[#2962FF] dark:bg-[#2962FF]/20 dark:text-[#6694FF]'
                        : 'text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-100 dark:hover:bg-[#1E2634]'
                    }`}
                  >
                    <ChartTypeIcon type={opt.id} />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right: Chart tools, Connection telemetry, Theme & Watchlist toggle */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <div className="hidden lg:flex items-center gap-1 mr-1">
          <button
            type="button"
            onClick={onToggleVolume}
            title="Toggle tick volume overlay"
            aria-pressed={showVolume}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF] ${
              showVolume
                ? 'bg-slate-100 dark:bg-[#1A2232] text-slate-900 dark:text-[#E6ECF5]'
                : 'text-slate-500 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-[#E6ECF5] hover:bg-slate-100 dark:hover:bg-[#18202E]'
            }`}
          >
            <BarChart2 className="w-3.5 h-3.5" />
            <span>Volume</span>
          </button>

          <button
            type="button"
            onClick={onToggleBidAsk}
            title="Toggle Bid/Ask price lines"
            aria-pressed={showBidAsk}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF] ${
              showBidAsk
                ? 'bg-slate-100 dark:bg-[#1A2232] text-slate-900 dark:text-[#E6ECF5]'
                : 'text-slate-500 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-[#E6ECF5] hover:bg-slate-100 dark:hover:bg-[#18202E]'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Bid/Ask</span>
          </button>

          <button
            type="button"
            onClick={onToggleMagnet}
            title="Toggle crosshair OHLC magnet"
            aria-pressed={magnetEnabled}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF] ${
              magnetEnabled
                ? 'bg-slate-100 dark:bg-[#1A2232] text-slate-900 dark:text-[#E6ECF5]'
                : 'text-slate-500 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-[#E6ECF5] hover:bg-slate-100 dark:hover:bg-[#18202E]'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>Magnet</span>
          </button>

          <button
            type="button"
            onClick={onResetZoom}
            title="Reset chart zoom (R)"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium text-slate-500 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-[#E6ECF5] hover:bg-slate-100 dark:hover:bg-[#18202E] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF]"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>

        {/* Real OANDA connection state (unboxed text) */}
        <div className="hidden sm:flex items-center gap-1.5 px-2 text-xs text-slate-500 dark:text-[#8693A6] whitespace-nowrap shrink-0">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isConnected
                ? 'bg-[#089981]'
                : isConfigured
                ? 'bg-amber-500'
                : 'bg-slate-400 dark:bg-slate-600'
            }`}
            aria-hidden="true"
          />
          <span className="font-mono">
            {isConnected
              ? `OANDA ${status?.environment === 'live' ? 'Live' : 'Practice'}`
              : isConfigured
              ? 'Reconnecting'
              : 'API Key Needed'}
          </span>
        </div>

        <button
          type="button"
          onClick={onManualRefresh}
          title="Refresh candles and quotes"
          aria-label="Refresh market data"
          className="p-2 rounded text-slate-500 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-[#E6ECF5] hover:bg-slate-100 dark:hover:bg-[#18202E] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF]"
        >
          <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          title="Chart settings"
          aria-label="Chart settings"
          className="p-2 rounded text-slate-500 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-[#E6ECF5] hover:bg-slate-100 dark:hover:bg-[#18202E] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF]"
        >
          <Settings className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="p-2 rounded text-slate-500 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-[#E6ECF5] hover:bg-slate-100 dark:hover:bg-[#18202E] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF]"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={onToggleWatchlist}
          title={watchlistOpen ? 'Hide watchlist' : 'Show watchlist'}
          aria-label={watchlistOpen ? 'Hide watchlist' : 'Show watchlist'}
          className="p-2 rounded text-slate-500 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-[#E6ECF5] hover:bg-slate-100 dark:hover:bg-[#18202E] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF]"
        >
          {watchlistOpen ? (
            <PanelRightClose className="w-4 h-4" />
          ) : (
            <PanelRightOpen className="w-4 h-4" />
          )}
        </button>
      </div>
    </header>
  );
}
