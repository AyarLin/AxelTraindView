import { ArrowDownRight, ArrowUpRight, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  INSTRUMENT_LIST,
  INSTRUMENTS,
  type InstrumentId,
  type InstrumentQuote,
} from '../types/forex';
import {
  formatPrice,
  formatSignedPct,
  formatSpreadPips,
  formatUtcTime,
  getActiveFxSessions,
} from '../utils/formatters';

interface WatchlistSidebarProps {
  open: boolean;
  onClose: () => void;
  selectedInstrument: InstrumentId;
  onSelectInstrument: (id: InstrumentId) => void;
  quotes: Partial<Record<InstrumentId, InstrumentQuote>>;
  candleCount: number;
  lastUpdatedAt: string | null;
}

type FlashDirection = 'up' | 'down' | null;

export function WatchlistSidebar({
  open,
  onClose,
  selectedInstrument,
  onSelectInstrument,
  quotes,
  candleCount,
  lastUpdatedAt,
}: WatchlistSidebarProps) {
  const [search, setSearch] = useState('');
  const prevMidRef = useRef<Partial<Record<InstrumentId, number>>>({});
  const [flashes, setFlashes] = useState<Partial<Record<InstrumentId, FlashDirection>>>({});

  // Track subtle directional tick flash when quotes update
  useEffect(() => {
    const nextFlashes: Partial<Record<InstrumentId, FlashDirection>> = {};
    let changed = false;

    for (const id of INSTRUMENT_LIST) {
      const q = quotes[id];
      if (!q) continue;
      const prev = prevMidRef.current[id];
      if (prev !== undefined && prev !== q.mid) {
        nextFlashes[id] = q.mid > prev ? 'up' : 'down';
        changed = true;
      }
      prevMidRef.current[id] = q.mid;
    }

    if (changed) {
      setFlashes(nextFlashes);
      const timer = window.setTimeout(() => setFlashes({}), 450);
      return () => window.clearTimeout(timer);
    }
  }, [quotes]);

  const filteredInstruments = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return INSTRUMENT_LIST;
    return INSTRUMENT_LIST.filter((id) => {
      const spec = INSTRUMENTS[id];
      return (
        spec.symbol.toLowerCase().includes(query) ||
        spec.name.toLowerCase().includes(query) ||
        id.toLowerCase().includes(query)
      );
    });
  }, [search]);

  const selectedSpec = INSTRUMENTS[selectedInstrument];
  const selectedQuote = quotes[selectedInstrument] ?? null;
  const sessions = getActiveFxSessions();

  const dayRangePct = useMemo(() => {
    if (
      !selectedQuote ||
      selectedQuote.dailyLow === null ||
      selectedQuote.dailyHigh === null ||
      selectedQuote.dailyHigh <= selectedQuote.dailyLow
    ) {
      return null;
    }
    const raw =
      ((selectedQuote.mid - selectedQuote.dailyLow) /
        (selectedQuote.dailyHigh - selectedQuote.dailyLow)) *
      100;
    return Math.max(0, Math.min(100, raw));
  }, [selectedQuote]);

  if (!open) return null;

  return (
    <>
      {/* Mobile backdrop */}
      <div
        className="fixed inset-0 z-30 bg-black/40 lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        aria-label="Watchlist and pair details"
        className="fixed right-0 top-11 bottom-0 z-40 w-80 lg:static lg:z-auto lg:w-80 shrink-0 flex flex-col bg-white dark:bg-[#111620] border-l border-slate-200 dark:border-[#1E2634] overflow-hidden"
      >
        {/* Watchlist Header & Search */}
        <div className="p-3 border-b border-slate-200 dark:border-[#1E2634] space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold tracking-wide text-slate-700 dark:text-[#CBD5E1]">
              Watchlist
            </h2>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono text-slate-400 dark:text-[#64748B]">
                {filteredInstruments.length} / {INSTRUMENT_LIST.length}
              </span>
              <button
                type="button"
                onClick={onClose}
                className="lg:hidden p-1 rounded text-slate-500 hover:text-slate-900 dark:text-[#8693A6] dark:hover:text-white cursor-pointer"
                aria-label="Close watchlist"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 dark:text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter pairs (e.g. EUR, XAU)..."
              aria-label="Filter watchlist pairs"
              className="w-full pl-8 pr-7 py-1.5 text-xs rounded bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#1E2634] text-slate-900 dark:text-[#E6ECF5] placeholder:text-slate-400 dark:placeholder:text-[#64748B] focus:outline-none focus:border-[#2962FF]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-[#CBD5E1] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Column Labels */}
        <div className="grid grid-cols-12 px-3 py-1.5 text-[11px] font-medium text-slate-500 dark:text-[#64748B] border-b border-slate-200 dark:border-[#1E2634]">
          <div className="col-span-5">Symbol</div>
          <div className="col-span-4 text-right">Bid / Ask</div>
          <div className="col-span-3 text-right">Chg %</div>
        </div>

        {/* Watchlist Rows */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1A2130]">
          {filteredInstruments.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-[#8693A6]">
              No matching pairs found.
            </div>
          ) : (
            filteredInstruments.map((id) => {
              const spec = INSTRUMENTS[id];
              const q = quotes[id];
              const active = id === selectedInstrument;
              const flash = flashes[id];
              const isPos = (q?.changePct ?? 0) >= 0;

              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectInstrument(id)}
                  className={`w-full grid grid-cols-12 items-center px-3 py-2.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2962FF] ${
                    active
                      ? 'bg-[#2962FF]/8 dark:bg-[#2962FF]/14'
                      : 'hover:bg-slate-50 dark:hover:bg-[#161D2A]'
                  } ${
                    flash === 'up'
                      ? 'bg-[#089981]/10'
                      : flash === 'down'
                      ? 'bg-[#F23645]/10'
                      : ''
                  }`}
                >
                  <div className="col-span-5 min-w-0 pr-2">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-xs font-semibold font-mono ${
                          active
                            ? 'text-[#2962FF] dark:text-[#6694FF]'
                            : 'text-slate-900 dark:text-[#E6ECF5]'
                        }`}
                      >
                        {spec.symbol}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#8693A6] truncate">
                      {spec.name}
                    </div>
                  </div>

                  <div className="col-span-4 text-right font-mono">
                    <div className="text-xs font-semibold text-slate-900 dark:text-[#E6ECF5]">
                      {q ? formatPrice(q.bid, spec.decimals) : '—'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#8693A6]">
                      {q ? formatPrice(q.ask, spec.decimals) : '—'}
                    </div>
                  </div>

                  <div className="col-span-3 text-right font-mono">
                    <div
                      className={`inline-flex items-center justify-end gap-0.5 text-xs font-medium ${
                        q?.changePct === null || q?.changePct === undefined
                          ? 'text-slate-400 dark:text-[#64748B]'
                          : isPos
                          ? 'text-[#089981]'
                          : 'text-[#F23645]'
                      }`}
                    >
                      {q?.changePct !== null && q?.changePct !== undefined && (
                        isPos ? (
                          <ArrowUpRight className="w-3 h-3 shrink-0" />
                        ) : (
                          <ArrowDownRight className="w-3 h-3 shrink-0" />
                        )
                      )}
                      <span>{formatSignedPct(q?.changePct)}</span>
                    </div>
                    <div className="text-[10px] text-slate-400 dark:text-[#64748B]">
                      {q ? `${formatSpreadPips(q.spreadPips)}p` : '—'}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Selected Instrument Market Inspector */}
        <div className="border-t border-slate-200 dark:border-[#1E2634] p-3.5 space-y-4 bg-slate-50/50 dark:bg-[#0E131C]">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-slate-900 dark:text-[#E6ECF5] font-mono">
                {selectedSpec.symbol}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#8693A6]">
                {selectedSpec.name}
              </div>
            </div>
            <span className="text-[11px] font-mono text-slate-500 dark:text-[#8693A6]">
              {selectedQuote
                ? selectedQuote.tradeable
                  ? 'Market Open'
                  : 'Market Closed'
                : 'Awaiting Feed'}
            </span>
          </div>

          {/* Bid / Spread / Ask Quote Strip */}
          <div className="grid grid-cols-2 gap-2">
            <div className="px-3 py-2 rounded bg-white dark:bg-[#111620] border border-slate-200 dark:border-[#1E2634]">
              <div className="text-[11px] text-slate-500 dark:text-[#8693A6]">Bid</div>
              <div className="text-sm font-semibold font-mono text-[#F23645] mt-0.5">
                {selectedQuote ? formatPrice(selectedQuote.bid, selectedSpec.decimals) : '—'}
              </div>
            </div>
            <div className="px-3 py-2 rounded bg-white dark:bg-[#111620] border border-slate-200 dark:border-[#1E2634]">
              <div className="text-[11px] text-slate-500 dark:text-[#8693A6]">Ask</div>
              <div className="text-sm font-semibold font-mono text-[#2962FF] mt-0.5">
                {selectedQuote ? formatPrice(selectedQuote.ask, selectedSpec.decimals) : '—'}
              </div>
            </div>
          </div>

          {/* Day's Range */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-500 dark:text-[#8693A6]">Daily Range</span>
              <span className="font-mono text-slate-600 dark:text-[#CBD5E1]">
                Spread {selectedQuote ? `${formatSpreadPips(selectedQuote.spreadPips)} pips` : '—'}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-[#1E2634] overflow-hidden relative">
              {dayRangePct !== null && (
                <div
                  className="absolute top-0 bottom-0 w-2 -ml-1 rounded-full bg-[#2962FF]"
                  style={{ left: `${dayRangePct}%` }}
                />
              )}
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-[#8693A6]">
              <span>
                {selectedQuote?.dailyLow !== null && selectedQuote?.dailyLow !== undefined
                  ? formatPrice(selectedQuote.dailyLow, selectedSpec.decimals)
                  : '—'}
              </span>
              <span>
                {selectedQuote?.dailyHigh !== null && selectedQuote?.dailyHigh !== undefined
                  ? formatPrice(selectedQuote.dailyHigh, selectedSpec.decimals)
                  : '—'}
              </span>
            </div>
          </div>

          {/* FX Sessions */}
          <div className="space-y-1.5 pt-1 border-t border-slate-200 dark:border-[#1E2634]">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-500 dark:text-[#8693A6]">Global Sessions</span>
              <span className="font-mono text-slate-400 dark:text-[#64748B]">UTC</span>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1">
              {sessions.map((s) => (
                <div
                  key={s.name}
                  className="flex items-center justify-between text-[11px]"
                >
                  <span className="text-slate-700 dark:text-[#CBD5E1]">{s.name}</span>
                  <span
                    className={`font-mono ${
                      s.open
                        ? 'text-[#089981]'
                        : 'text-slate-400 dark:text-[#64748B]'
                    }`}
                  >
                    {s.open ? 'Open' : 'Closed'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Footer Sync Metadata */}
          <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-[#1E2634] text-[11px] font-mono text-slate-400 dark:text-[#64748B]">
            <span>{candleCount > 0 ? `${candleCount} bars` : 'No bars'}</span>
            <span>
              {selectedQuote
                ? `Tick ${formatUtcTime(selectedQuote.time)}`
                : lastUpdatedAt
                ? 'Synced'
                : 'Waiting'}
            </span>
          </div>
        </div>
      </aside>
    </>
  );
}
