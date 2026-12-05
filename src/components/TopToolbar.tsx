import {
  Check,
  ChevronDown,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Redo2,
  Search,
  Sun,
  Undo2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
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
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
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

const PINNED_TIMEFRAMES: TimeframeId[] = ['M15', 'H1', 'H4'];

function ChartTypeIcon({ type }: { type: ChartType }) {
  if (type === 'line') {
    return (
      <svg width="16" height="16" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <path
          d="M2.5 13L6.5 8.5L10.25 11.25L15.5 4.75"
          stroke="currentColor"
          strokeWidth="1.5"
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
      <rect x="11" y="6.5" width="3" height="6.5" rx="0.6" stroke="currentColor" strokeWidth="1.35" />
    </svg>
  );
}

function HexagonSettingsIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M10 2.3L16.5 6.05V13.95L10 17.7L3.5 13.95V6.05L10 2.3Z"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinejoin="round"
      />
      <circle cx="10" cy="10" r="2.65" stroke="currentColor" strokeWidth="1.45" />
    </svg>
  );
}

function FullscreenIcon({ active }: { active: boolean }) {
  if (active) {
    return (
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path
          d="M7.5 3.5V6.5C7.5 7.05 7.05 7.5 6.5 7.5H3.5M12.5 3.5V6.5C12.5 7.05 12.95 7.5 13.5 7.5H16.5M7.5 16.5V13.5C7.5 12.95 7.05 12.5 6.5 12.5H3.5M12.5 16.5V13.5C12.5 12.95 12.95 12.5 13.5 12.5H16.5"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M3.5 7V4.5C3.5 3.95 3.95 3.5 4.5 3.5H7M13 3.5H15.5C16.05 3.5 16.5 3.95 16.5 4.5V7M3.5 13V15.5C3.5 16.05 3.95 16.5 4.5 16.5H7M13 16.5H15.5C16.05 16.5 16.5 16.05 16.5 15.5V13"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function HeaderDivider() {
  return <div className="h-4 w-px bg-slate-200 dark:bg-[#2A2E39] shrink-0 mx-0.5" />;
}

export function TopToolbar({
  selectedInstrument,
  onSelectInstrument,
  selectedTimeframe,
  onSelectTimeframe,
  chartType,
  onSelectChartType,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  theme,
  onToggleTheme,
  watchlistOpen,
  onToggleWatchlist,
  onOpenSettings,
}: TopToolbarProps) {
  const [symbolMenuOpen, setSymbolMenuOpen] = useState(false);
  const [symbolSearch, setSymbolSearch] = useState('');
  const [tfMenuOpen, setTfMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(document.fullscreenElement));

  const symbolMenuRef = useRef<HTMLDivElement | null>(null);
  const tfMenuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const activeSpec = INSTRUMENTS[selectedInstrument];
  const compactTicker = activeSpec.symbol.replace('/', '');

  const visibleQuickTimeframes = useMemo(() => {
    if (PINNED_TIMEFRAMES.includes(selectedTimeframe)) {
      return PINNED_TIMEFRAMES;
    }
    return [...PINNED_TIMEFRAMES, selectedTimeframe];
  }, [selectedTimeframe]);

  const filteredInstruments = useMemo(() => {
    const q = symbolSearch.trim().toLowerCase();
    if (!q) return INSTRUMENT_LIST;
    return INSTRUMENT_LIST.filter((id) => {
      const spec = INSTRUMENTS[id];
      return (
        spec.symbol.toLowerCase().includes(q) ||
        spec.symbol.replace('/', '').toLowerCase().includes(q) ||
        spec.name.toLowerCase().includes(q)
      );
    });
  }, [symbolSearch]);

  useEffect(() => {
    if (symbolMenuOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 0);
    } else {
      setSymbolSearch('');
    }
  }, [symbolMenuOpen]);

  useEffect(() => {
    if (!symbolMenuOpen && !tfMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (symbolMenuOpen && symbolMenuRef.current && !symbolMenuRef.current.contains(target)) {
        setSymbolMenuOpen(false);
      }
      if (tfMenuOpen && tfMenuRef.current && !tfMenuRef.current.contains(target)) {
        setTfMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSymbolMenuOpen(false);
        setTfMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [symbolMenuOpen, tfMenuOpen]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen API rejections in restricted environments
    }
  };

  return (
    <header className="h-11 shrink-0 flex items-center justify-between gap-2 px-2.5 sm:px-3 bg-white dark:bg-[#0F1116] border-b border-slate-200 dark:border-[#222631] select-none">
      {/* Left Navigation Cluster */}
      <div className="flex items-center gap-1.5 min-w-0">
        {/* Brand Avatar Circle */}
        <div
          title="VantageFX"
          className="w-7 h-7 rounded-full border border-slate-300 dark:border-[#363A45] bg-slate-50 dark:bg-[#131722] flex items-center justify-center shrink-0 text-slate-800 dark:text-[#E6ECF5]"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M5 17L10.2 6.5L13.8 13.5L19 7"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M15.8 7H19V10.2"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        {/* Symbol Selector Pill */}
        <div ref={symbolMenuRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setSymbolMenuOpen((v) => !v)}
            aria-haspopup="listbox"
            aria-expanded={symbolMenuOpen}
            title="Switch symbol (Keys 1-4)"
            className="h-7 pl-3 pr-1.5 rounded-full flex items-center gap-2 bg-slate-100 hover:bg-slate-200/90 dark:bg-[#2A2E39] dark:hover:bg-[#363A45] text-slate-900 dark:text-[#F0F3FA] text-xs font-semibold tracking-wide transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF]"
          >
            <span className="whitespace-nowrap">{compactTicker}</span>
            <span className="w-5 h-5 rounded-full bg-white/85 dark:bg-[#131722] flex items-center justify-center text-slate-600 dark:text-[#9BA3B4] shrink-0">
              <svg width="12" height="12" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                <path d="M5.5 2.5V5M5.5 11.5V15.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                <rect x="4" y="5" width="3" height="6.5" rx="0.6" stroke="currentColor" strokeWidth="1.4" />
                <path d="M12.5 3.5V6.5M12.5 13V15.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                <rect x="11" y="6.5" width="3" height="6.5" rx="0.6" stroke="currentColor" strokeWidth="1.4" />
              </svg>
            </span>
          </button>

          {symbolMenuOpen && (
            <div
              role="listbox"
              aria-label="Symbols"
              className="absolute left-0 top-full mt-1.5 w-60 rounded-lg bg-white dark:bg-[#161B26] border border-slate-200 dark:border-[#2A2E39] shadow-2xl z-50 overflow-hidden"
            >
              <div className="p-2 border-b border-slate-200 dark:border-[#222631]">
                <div className="flex items-center gap-1.5 px-2 py-1 rounded bg-slate-100 dark:bg-[#0F1116] border border-slate-200 dark:border-[#2A2E39]">
                  <Search className="w-3.5 h-3.5 text-slate-400 dark:text-[#788195] shrink-0" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={symbolSearch}
                    onChange={(e) => setSymbolSearch(e.target.value)}
                    placeholder="Symbol Search..."
                    className="w-full bg-transparent text-xs text-slate-900 dark:text-[#E6ECF5] placeholder:text-slate-400 dark:placeholder:text-[#6B7280] focus:outline-none"
                  />
                </div>
              </div>
              <div className="py-1">
                {filteredInstruments.map((id) => {
                  const spec = INSTRUMENTS[id];
                  const active = id === selectedInstrument;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        onSelectInstrument(id);
                        setSymbolMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#2962FF]/12 text-[#2962FF] dark:bg-[#2962FF]/20 dark:text-[#759DFF]'
                          : 'text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-100 dark:hover:bg-[#1E222D]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold tracking-tight">
                          {spec.symbol.replace('/', '')}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-[#788195] truncate">
                          {spec.name}
                        </div>
                      </div>
                      {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
                {filteredInstruments.length === 0 && (
                  <div className="px-3 py-3 text-center text-xs text-slate-400 dark:text-[#788195]">
                    No matching symbols
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <HeaderDivider />

        {/* Timeframe Quick Buttons + Dropdown */}
        <div ref={tfMenuRef} className="relative flex items-center gap-0.5 shrink-0">
          <div className="hidden sm:flex items-center gap-0.5" role="group" aria-label="Timeframes">
            {visibleQuickTimeframes.map((tfId) => {
              const tf = TIMEFRAMES.find((t) => t.id === tfId);
              if (!tf) return null;
              const active = tf.id === selectedTimeframe;
              return (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => onSelectTimeframe(tf.id)}
                  className={`h-7 px-2 rounded-[5px] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF] ${
                    active
                      ? 'bg-slate-200 text-slate-900 dark:bg-[#2A2E39] dark:text-[#F0F3FA]'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-[#B2B5BE] dark:hover:text-[#F0F3FA] dark:hover:bg-[#1E222D]'
                  }`}
                >
                  {tf.label.toLowerCase()}
                </button>
              );
            })}
          </div>

          {/* Mobile active timeframe label */}
          <button
            type="button"
            onClick={() => setTfMenuOpen((v) => !v)}
            className="sm:hidden h-7 px-2 rounded-[5px] text-xs font-medium bg-slate-200 text-slate-900 dark:bg-[#2A2E39] dark:text-[#F0F3FA] cursor-pointer"
          >
            {TIMEFRAMES.find((t) => t.id === selectedTimeframe)?.label.toLowerCase() ??
              selectedTimeframe}
          </button>

          <button
            type="button"
            onClick={() => setTfMenuOpen((v) => !v)}
            title="All timeframes"
            aria-label="All timeframes"
            aria-expanded={tfMenuOpen}
            aria-haspopup="menu"
            className={`h-7 w-5 flex items-center justify-center rounded-[5px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF] ${
              tfMenuOpen
                ? 'bg-slate-200 text-slate-900 dark:bg-[#2A2E39] dark:text-[#F0F3FA]'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-[#9BA3B4] dark:hover:text-[#F0F3FA] dark:hover:bg-[#1E222D]'
            }`}
          >
            <ChevronDown className="w-3 h-3" />
          </button>

          {tfMenuOpen && (
            <div
              role="menu"
              aria-label="Timeframe options"
              className="absolute left-0 top-full mt-1.5 w-32 py-1 rounded-md bg-white dark:bg-[#161B26] border border-slate-200 dark:border-[#2A2E39] shadow-xl z-50"
            >
              {TIMEFRAMES.map((tf) => {
                const active = tf.id === selectedTimeframe;
                return (
                  <button
                    key={tf.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => {
                      onSelectTimeframe(tf.id);
                      setTfMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-1.5 text-xs font-medium text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#2962FF]/12 text-[#2962FF] dark:bg-[#2962FF]/20 dark:text-[#759DFF]'
                        : 'text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-100 dark:hover:bg-[#1E222D]'
                    }`}
                  >
                    <span>{tf.label.toLowerCase()}</span>
                    {active && <Check className="w-3 h-3" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <HeaderDivider />

        {/* Chart Type Quick Toggles (Candles / Line) */}
        <div className="flex items-center gap-0.5 shrink-0" role="group" aria-label="Chart style">
          <button
            type="button"
            onClick={() => onSelectChartType('candles')}
            title="Candles"
            aria-label="Candles chart"
            aria-pressed={chartType === 'candles'}
            className={`h-7 w-7 flex items-center justify-center rounded-[5px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF] ${
              chartType === 'candles'
                ? 'bg-slate-200 text-slate-900 dark:bg-[#2A2E39] dark:text-[#F0F3FA]'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-[#B2B5BE] dark:hover:text-[#F0F3FA] dark:hover:bg-[#1E222D]'
            }`}
          >
            <ChartTypeIcon type="candles" />
          </button>

          <button
            type="button"
            onClick={() => onSelectChartType('line')}
            title="Line"
            aria-label="Line chart"
            aria-pressed={chartType === 'line'}
            className={`h-7 w-7 flex items-center justify-center rounded-[5px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF] ${
              chartType === 'line'
                ? 'bg-slate-200 text-slate-900 dark:bg-[#2A2E39] dark:text-[#F0F3FA]'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-[#B2B5BE] dark:hover:text-[#F0F3FA] dark:hover:bg-[#1E222D]'
            }`}
          >
            <ChartTypeIcon type="line" />
          </button>
        </div>

        <HeaderDivider />

        {/* Undo / Redo */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo drawing (Ctrl+Z)"
            aria-label="Undo"
            className={`h-7 w-7 flex items-center justify-center rounded-[5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF] ${
              canUndo
                ? 'text-slate-700 hover:text-slate-900 hover:bg-slate-100 dark:text-[#B2B5BE] dark:hover:text-[#F0F3FA] dark:hover:bg-[#1E222D] cursor-pointer'
                : 'text-slate-300 dark:text-[#434651] cursor-default'
            }`}
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo drawing (Ctrl+Y)"
            aria-label="Redo"
            className={`h-7 w-7 flex items-center justify-center rounded-[5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF] ${
              canRedo
                ? 'text-slate-700 hover:text-slate-900 hover:bg-slate-100 dark:text-[#B2B5BE] dark:hover:text-[#F0F3FA] dark:hover:bg-[#1E222D] cursor-pointer'
                : 'text-slate-300 dark:text-[#434651] cursor-default'
            }`}
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Right Navigation Cluster */}
      <div className="flex items-center gap-1 shrink-0">

        <button
          type="button"
          onClick={onOpenSettings}
          title="Chart settings"
          aria-label="Chart settings"
          className="h-7 w-7 flex items-center justify-center rounded-[5px] text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-[#B2B5BE] dark:hover:text-[#F0F3FA] dark:hover:bg-[#1E222D] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF]"
        >
          <HexagonSettingsIcon />
        </button>

        <button
          type="button"
          onClick={handleToggleFullscreen}
          title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen mode'}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen mode'}
          aria-pressed={isFullscreen}
          className={`h-7 w-7 flex items-center justify-center rounded-[5px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF] ${
            isFullscreen
              ? 'bg-slate-200 text-slate-900 dark:bg-[#2A2E39] dark:text-[#F0F3FA]'
              : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-[#B2B5BE] dark:hover:text-[#F0F3FA] dark:hover:bg-[#1E222D]'
          }`}
        >
          <FullscreenIcon active={isFullscreen} />
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="h-7 w-7 flex items-center justify-center rounded-[5px] text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-[#B2B5BE] dark:hover:text-[#F0F3FA] dark:hover:bg-[#1E222D] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF]"
        >
          {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={onToggleWatchlist}
          title={watchlistOpen ? 'Hide watchlist' : 'Show watchlist'}
          aria-label={watchlistOpen ? 'Hide watchlist' : 'Show watchlist'}
          className="h-7 w-7 flex items-center justify-center rounded-[5px] text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-[#B2B5BE] dark:hover:text-[#F0F3FA] dark:hover:bg-[#1E222D] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF]"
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
