import {
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Pencil,
  SlidersHorizontal,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_FIB_LEVELS,
  DEFAULT_POSITION_CALC,
  DEFAULT_POSITION_STATS,
  DRAWING_TOOL_LABELS,
  type DrawingItem,
  type DrawingLineStyle,
  type FibAlignH,
  type FibAlignV,
  type FibLevelConfig,
  type FibLevelsMode,
  type PositionCalcConfig,
  type PositionCurrency,
  type PositionStatsVisibility,
  type QtyPrecisionOption,
} from '../types/drawings';
import { TIMEFRAMES, type InstrumentSpec, type TimeframeId } from '../types/forex';

type PropTab = 'inputs' | 'style' | 'visibility';

interface DrawingSettingsModalProps {
  item: DrawingItem | null;
  spec: InstrumentSpec;
  onUpdate: (id: string, patch: Partial<DrawingItem>) => void;
  onClone: (id: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

const SWATCHES = ['#E6ECF5', '#2962FF', '#089981', '#F23645', '#F59E0B', '#A855F7', '#06B6D4'];
const POSITION_CURRENCIES: PositionCurrency[] = ['Default', 'USD', 'EUR', 'GBP', 'JPY'];
const QTY_PRECISIONS: QtyPrecisionOption[] = ['Default', '0', '1', '2', '3', '4'];

const STATS_OPTIONS: Array<{ key: keyof PositionStatsVisibility; label: string }> = [
  { key: 'tpPriceOffset', label: 'TP price offset' },
  { key: 'tpPercentOffset', label: 'TP percent offset' },
  { key: 'tpTickOffset', label: 'TP tick offset' },
  { key: 'tpAmount', label: 'TP amount' },
  { key: 'tpPl', label: 'TP PL' },
  { key: 'openClosedPl', label: 'Open/closed PL' },
  { key: 'qty', label: 'Qty' },
  { key: 'riskRewardRatio', label: 'Risk/reward ratio' },
  { key: 'slPriceOffset', label: 'SL price offset' },
  { key: 'slPercentOffset', label: 'SL percent offset' },
  { key: 'slTickOffset', label: 'SL tick offset' },
  { key: 'slAmount', label: 'SL amount' },
  { key: 'slPl', label: 'SL PL' },
];

function NumericField({
  value,
  step,
  min,
  decimals,
  onCommit,
  className = '',
}: {
  value: number;
  step?: number;
  min?: number;
  decimals?: number;
  onCommit: (next: number) => void;
  className?: string;
}) {
  const formatVal = (v: number) =>
    decimals !== undefined ? v.toFixed(decimals) : String(v);
  const [draft, setDraft] = useState<string>(() => formatVal(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(formatVal(value));
    }
  }, [value, decimals, focused]);

  return (
    <input
      type="number"
      step={step}
      min={min}
      value={draft}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        const parsed = parseFloat(raw);
        if (Number.isFinite(parsed) && (min === undefined || parsed >= min)) {
          onCommit(parsed);
        }
      }}
      onBlur={() => {
        setFocused(false);
        const parsed = parseFloat(draft);
        if (Number.isFinite(parsed) && (min === undefined || parsed >= min)) {
          onCommit(parsed);
          setDraft(formatVal(parsed));
        } else {
          setDraft(formatVal(value));
        }
      }}
      className={`px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-[6px] bg-slate-50 dark:bg-[#131722] border border-slate-200 dark:border-[#2A2E39] text-slate-900 dark:text-[#D1D4DC] focus:outline-none focus:border-[#2962FF] ${className}`}
    />
  );
}

export function DrawingSettingsModal({
  item,
  spec,
  onUpdate,
  onClone,
  onDelete,
  onClose,
}: DrawingSettingsModalProps) {
  const isPositionInit = item?.type === 'long' || item?.type === 'short';
  const [tab, setTab] = useState<PropTab>(isPositionInit ? 'inputs' : 'style');
  const [editingTitle, setEditingTitle] = useState(false);
  const [openPopover, setOpenPopover] = useState<
    'lines' | 'stopColor' | 'targetColor' | 'textColor' | 'stats' | 'template' | null
  >(null);
  const [statsAnchor, setStatsAnchor] = useState<{ left: number; bottom: number; width: number } | null>(null);
  const snapshotRef = useRef<DrawingItem | null>(null);
  const modalCardRef = useRef<HTMLDivElement | null>(null);
  const statsBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!item) {
      snapshotRef.current = null;
      return;
    }
    const isPos = item.type === 'long' || item.type === 'short';
    setTab(isPos ? 'inputs' : 'style');
    setEditingTitle(false);
    setOpenPopover(null);
    snapshotRef.current = {
      ...item,
      points: item.points.map((p) => ({ ...p })),
      positionCalc: item.positionCalc ? { ...item.positionCalc } : undefined,
      posStatsVisibility: item.posStatsVisibility ? { ...item.posStatsVisibility } : undefined,
      fibLevels: item.fibLevels ? item.fibLevels.map((l) => ({ ...l })) : undefined,
      visibleTimeframes: item.visibleTimeframes ? [...item.visibleTimeframes] : undefined,
    };
  }, [item?.id]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (openPopover) {
          setOpenPopover(null);
          return;
        }
        onClose();
      }
    };
    const onMouseDownOutside = (e: MouseEvent) => {
      if (!openPopover) return;
      const target = e.target as HTMLElement;
      if (!target.closest('[data-modal-popover]')) {
        setOpenPopover(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onMouseDownOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onMouseDownOutside);
    };
  }, [item, onClose, openPopover]);

  if (!item) return null;

  const isPosition = item.type === 'long' || item.type === 'short';
  const isLong = item.type === 'long';
  const isTextLike = item.type === 'text' || item.type === 'callout';
  const isLineLike =
    item.type === 'trendline' ||
    item.type === 'arrow' ||
    item.type === 'ray' ||
    item.type === 'info_line' ||
    item.type === 'trend_angle' ||
    item.type === 'extended' ||
    item.type === 'horizontal' ||
    item.type === 'horizontal_ray' ||
    item.type === 'vertical' ||
    item.type === 'crossline' ||
    item.type === 'rectangle' ||
    item.type === 'fib' ||
    item.type === 'path' ||
    item.type === 'brush' ||
    item.type === 'callout';
  const canExtend =
    item.type === 'trendline' ||
    item.type === 'arrow' ||
    item.type === 'ray' ||
    item.type === 'info_line' ||
    item.type === 'rectangle' ||
    item.type === 'fib';

  const opacity = item.opacity ?? 1;
  const lineStyle = item.lineStyle ?? 'solid';
  const fibLevels: FibLevelConfig[] = item.fibLevels ?? DEFAULT_FIB_LEVELS;
  const posCalc: PositionCalcConfig = {
    ...DEFAULT_POSITION_CALC,
    ...(item.positionCalc ?? {}),
  };
  const posStats: PositionStatsVisibility = {
    ...DEFAULT_POSITION_STATS,
    ...(item.posStatsVisibility ?? {}),
  };

  const posLineColor = item.posLineColor ?? '#94A3B8';
  const posLineOpacity = item.posLineOpacity ?? 0.85;
  const posStopColor = item.posStopColor ?? '#DF2938';
  const posStopOpacity = item.posStopOpacity ?? 0.22;
  const posTargetColor = item.posTargetColor ?? '#089981';
  const posTargetOpacity = item.posTargetOpacity ?? 0.16;
  const posTextColor = item.posTextColor ?? '#0B0E14';
  const posFontSize = item.posFontSize ?? 12;

  const allTimeframesVisible = !item.visibleTimeframes || item.visibleTimeframes.length === 0;

  const toggleTimeframe = (tfId: TimeframeId) => {
    const current = item.visibleTimeframes && item.visibleTimeframes.length > 0
      ? item.visibleTimeframes
      : TIMEFRAMES.map((t) => t.id);
    const exists = current.includes(tfId);
    const next = exists ? current.filter((t) => t !== tfId) : [...current, tfId];
    if (next.length === 0) return; // Keep at least 1 active
    onUpdate(item.id, {
      visibleTimeframes: next.length === TIMEFRAMES.length ? undefined : next,
    });
  };

  const updatePointPrice = (pointIdx: number, rawVal: string) => {
    const parsed = parseFloat(rawVal);
    if (!Number.isFinite(parsed) || !item.points[pointIdx]) return;
    const nextPoints = item.points.map((pt, idx) =>
      idx === pointIdx ? { ...pt, price: parsed } : pt
    );
    onUpdate(item.id, { points: nextPoints });
  };

  const updatePositionPrice = (kind: 'entry' | 'tp' | 'sl', nextVal: number) => {
    if (!Number.isFinite(nextVal) || item.points.length < 3) return;
    const [p0, p1, p2] = item.points;
    if (kind === 'entry') {
      const nextTp = isLong ? Math.max(nextVal, p1.price) : Math.min(nextVal, p1.price);
      const nextSl = isLong ? Math.min(nextVal, p2.price) : Math.max(nextVal, p2.price);
      onUpdate(item.id, {
        points: [
          { ...p0, price: nextVal },
          { ...p1, price: nextTp },
          { ...p2, price: nextSl },
        ],
      });
    } else if (kind === 'tp') {
      const clampedTp = isLong ? Math.max(p0.price, nextVal) : Math.min(p0.price, nextVal);
      onUpdate(item.id, {
        points: [p0, { ...p1, price: clampedTp }, p2],
      });
    } else {
      const clampedSl = isLong ? Math.min(p0.price, nextVal) : Math.max(p0.price, nextVal);
      onUpdate(item.id, {
        points: [p0, p1, { ...p2, price: clampedSl }],
      });
    }
  };

  const updatePositionTicks = (kind: 'tp' | 'sl', rawTicks: number) => {
    if (!Number.isFinite(rawTicks) || item.points.length < 3) return;
    const ticks = Math.max(0, Math.round(rawTicks));
    const entry = item.points[0].price;
    const delta = ticks * spec.minMove;
    if (kind === 'tp') {
      const nextTp = isLong ? entry + delta : entry - delta;
      updatePositionPrice('tp', nextTp);
    } else {
      const nextSl = isLong ? entry - delta : entry + delta;
      updatePositionPrice('sl', nextSl);
    }
  };

  const handleCancel = () => {
    const snap = snapshotRef.current;
    if (snap && snap.id === item.id) {
      onUpdate(item.id, snap);
    }
    onClose();
  };

  const entryPrice = item.points[0]?.price ?? 0;
  const tpPrice = item.points[1]?.price ?? entryPrice;
  const slPrice = item.points[2]?.price ?? entryPrice;
  const tpTicks = Math.round(Math.abs(tpPrice - entryPrice) / spec.minMove);
  const slTicks = Math.round(Math.abs(slPrice - entryPrice) / spec.minMove);

  const selectedStatsSummary = STATS_OPTIONS.filter((opt) => posStats[opt.key])
    .map((opt) => opt.label)
    .join(', ');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Drawing properties"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
    >
      <div
        ref={modalCardRef}
        className={`w-full ${
          isPosition ? 'max-w-[388px]' : 'max-w-lg'
        } bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#2A2E39] rounded-lg shadow-2xl overflow-visible flex flex-col max-h-[88vh]`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-[#2A2E39]">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {!isPosition && <SlidersHorizontal className="w-4 h-4 text-[#2962FF] shrink-0" />}
            {isPosition && editingTitle ? (
              <input
                type="text"
                autoFocus
                value={item.name ?? ''}
                placeholder={isLong ? 'Long position' : 'Short position'}
                onChange={(e) => onUpdate(item.id, { name: e.target.value })}
                onBlur={() => setEditingTitle(false)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') setEditingTitle(false);
                }}
                className="px-2 py-0.5 text-sm font-semibold rounded bg-slate-100 dark:bg-[#1E222D] border border-[#2962FF] text-slate-900 dark:text-[#E6ECF5] focus:outline-none w-44"
              />
            ) : (
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-[15px] font-semibold text-slate-900 dark:text-[#E6ECF5] truncate">
                  {item.name ||
                    (isPosition
                      ? isLong
                        ? 'Long position'
                        : 'Short position'
                      : `${DRAWING_TOOL_LABELS[item.type]} Settings`)}
                </h2>
                {isPosition && (
                  <button
                    type="button"
                    onClick={() => setEditingTitle(true)}
                    title="Rename"
                    className="p-1 rounded text-slate-400 hover:text-slate-800 dark:text-[#787B86] dark:hover:text-white cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onUpdate(item.id, { locked: !item.locked })}
              title={item.locked ? 'Unlock' : 'Lock'}
              className={`p-1.5 rounded cursor-pointer ${
                item.locked
                  ? 'text-[#2962FF] bg-[#2962FF]/10'
                  : 'text-slate-500 dark:text-[#8693A6] hover:bg-slate-100 dark:hover:bg-[#1E222D]'
              }`}
            >
              {item.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => onUpdate(item.id, { hidden: !item.hidden })}
              title={item.hidden ? 'Show' : 'Hide'}
              className="p-1.5 rounded text-slate-500 dark:text-[#8693A6] hover:bg-slate-100 dark:hover:bg-[#1E222D] cursor-pointer"
            >
              {item.hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => {
                onClone(item.id);
                onClose();
              }}
              title="Duplicate (Ctrl+D)"
              className="p-1.5 rounded text-slate-500 dark:text-[#8693A6] hover:bg-slate-100 dark:hover:bg-[#1E222D] cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                onDelete(item.id);
                onClose();
              }}
              title="Delete"
              className="p-1.5 rounded text-[#F23645] hover:bg-[#F23645]/10 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-1.5 rounded text-slate-500 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-tabs */}
        <div className="flex items-center gap-3 px-4 pt-2 border-b border-slate-200 dark:border-[#2A2E39]">
          {(isPosition
            ? ([
                { id: 'inputs', label: 'Inputs' },
                { id: 'style', label: 'Style' },
                { id: 'visibility', label: 'Visibility' },
              ] as const)
            : ([
                { id: 'style', label: 'Style & Coordinates' },
                { id: 'visibility', label: 'Timeframe Visibility' },
              ] as const)
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setOpenPopover(null);
              }}
              className={`px-1 py-2 text-[13px] font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                tab === t.id
                  ? isPosition
                    ? 'border-slate-900 dark:border-white text-slate-900 dark:text-white'
                    : 'border-[#2962FF] text-[#2962FF] dark:text-[#6694FF]'
                  : 'border-transparent text-slate-500 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-[#E6ECF5]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto space-y-3.5 flex-1">
          {isPosition && tab === 'inputs' && (
            <div className="space-y-3">
              {/* Account size */}
              <div className="grid grid-cols-[120px_1fr] items-center gap-2">
                <label className="text-[12.5px] text-slate-600 dark:text-[#B2B5BE]">
                  Account size
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <NumericField
                    value={posCalc.accountBalance}
                    min={0}
                    step={100}
                    onCommit={(val) =>
                      onUpdate(item.id, {
                        positionCalc: { ...posCalc, accountBalance: val },
                      })
                    }
                    className="w-full"
                  />
                  <select
                    value={posCalc.accountCurrency ?? 'Default'}
                    onChange={(e) =>
                      onUpdate(item.id, {
                        positionCalc: {
                          ...posCalc,
                          accountCurrency: e.target.value as PositionCurrency,
                        },
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-[6px] bg-slate-50 dark:bg-[#131722] border border-slate-200 dark:border-[#2A2E39] text-slate-900 dark:text-[#D1D4DC] focus:outline-none focus:border-[#2962FF]"
                  >
                    {POSITION_CURRENCIES.map((cur) => (
                      <option key={cur} value={cur}>
                        {cur}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Lot size */}
              <div className="grid grid-cols-[120px_1fr] items-center gap-2">
                <label className="text-[12.5px] text-slate-600 dark:text-[#B2B5BE]">
                  Lot size
                </label>
                <div className="w-[108px]">
                  <NumericField
                    value={posCalc.lotSize ?? 1}
                    min={0.0001}
                    step={1}
                    onCommit={(val) =>
                      onUpdate(item.id, {
                        positionCalc: { ...posCalc, lotSize: Math.max(0.0001, val) },
                      })
                    }
                    className="w-full"
                  />
                </div>
              </div>

              {/* Risk */}
              <div className="grid grid-cols-[120px_1fr] items-center gap-2">
                <label className="text-[12.5px] text-slate-600 dark:text-[#B2B5BE]">
                  Risk
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <NumericField
                    value={
                      posCalc.riskMode === 'percent' ? posCalc.riskPercent : posCalc.riskAmount
                    }
                    min={0}
                    step={posCalc.riskMode === 'percent' ? 0.25 : 10}
                    decimals={posCalc.riskMode === 'percent' ? 2 : undefined}
                    onCommit={(val) =>
                      onUpdate(item.id, {
                        positionCalc:
                          posCalc.riskMode === 'percent'
                            ? { ...posCalc, riskPercent: val }
                            : { ...posCalc, riskAmount: val },
                      })
                    }
                    className="w-full"
                  />
                  <select
                    value={posCalc.riskMode}
                    onChange={(e) =>
                      onUpdate(item.id, {
                        positionCalc: {
                          ...posCalc,
                          riskMode: e.target.value as 'percent' | 'amount',
                        },
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-[6px] bg-slate-50 dark:bg-[#131722] border border-slate-200 dark:border-[#2A2E39] text-slate-900 dark:text-[#D1D4DC] focus:outline-none focus:border-[#2962FF]"
                  >
                    <option value="percent">%</option>
                    <option value="amount">
                      {posCalc.accountCurrency && posCalc.accountCurrency !== 'Default'
                        ? posCalc.accountCurrency
                        : 'USD'}
                    </option>
                  </select>
                </div>
              </div>

              {/* Entry price */}
              <div className="grid grid-cols-[120px_1fr] items-center gap-2">
                <label className="text-[12.5px] text-slate-600 dark:text-[#B2B5BE]">
                  Entry price
                </label>
                <div className="w-[108px]">
                  <NumericField
                    value={entryPrice}
                    step={spec.minMove}
                    decimals={spec.decimals}
                    onCommit={(val) => updatePositionPrice('entry', val)}
                    className="w-full"
                  />
                </div>
              </div>

              {/* Leverage */}
              <div className="grid grid-cols-[120px_1fr] items-center gap-2">
                <label className="text-[12.5px] text-slate-600 dark:text-[#B2B5BE]">
                  Leverage
                </label>
                <div className="w-[108px]">
                  <NumericField
                    value={posCalc.leverage ?? 10000}
                    min={1}
                    step={10}
                    decimals={1}
                    onCommit={(val) =>
                      onUpdate(item.id, {
                        positionCalc: { ...posCalc, leverage: Math.max(1, val) },
                      })
                    }
                    className="w-full"
                  />
                </div>
              </div>

              {/* PROFIT LEVEL */}
              <div className="pt-2">
                <div className="text-[10.5px] font-medium uppercase tracking-wider text-slate-400 dark:text-[#787B86] mb-2">
                  PROFIT LEVEL
                </div>
                <div className="space-y-2.5">
                  <div className="grid grid-cols-[120px_1fr] items-center gap-2">
                    <label className="text-[12.5px] text-slate-600 dark:text-[#B2B5BE]">
                      Ticks
                    </label>
                    <div className="w-[108px]">
                      <NumericField
                        value={tpTicks}
                        min={0}
                        step={1}
                        onCommit={(val) => updatePositionTicks('tp', val)}
                        className="w-full"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-[120px_1fr] items-center gap-2">
                    <label className="text-[12.5px] text-slate-600 dark:text-[#B2B5BE]">
                      Price
                    </label>
                    <div className="w-[108px]">
                      <NumericField
                        value={tpPrice}
                        step={spec.minMove}
                        decimals={spec.decimals}
                        onCommit={(val) => updatePositionPrice('tp', val)}
                        className="w-full"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* STOP LEVEL */}
              <div className="pt-2">
                <div className="text-[10.5px] font-medium uppercase tracking-wider text-slate-400 dark:text-[#787B86] mb-2">
                  STOP LEVEL
                </div>
                <div className="space-y-2.5">
                  <div className="grid grid-cols-[120px_1fr] items-center gap-2">
                    <label className="text-[12.5px] text-slate-600 dark:text-[#B2B5BE]">
                      Ticks
                    </label>
                    <div className="w-[108px]">
                      <NumericField
                        value={slTicks}
                        min={0}
                        step={1}
                        onCommit={(val) => updatePositionTicks('sl', val)}
                        className="w-full"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-[120px_1fr] items-center gap-2">
                    <label className="text-[12.5px] text-slate-600 dark:text-[#B2B5BE]">
                      Price
                    </label>
                    <div className="w-[108px]">
                      <NumericField
                        value={slPrice}
                        step={spec.minMove}
                        decimals={spec.decimals}
                        onCommit={(val) => updatePositionPrice('sl', val)}
                        className="w-full"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* QTY precision */}
              <div className="grid grid-cols-[120px_1fr] items-center gap-2 pt-1">
                <label className="text-[12.5px] text-slate-600 dark:text-[#B2B5BE]">
                  QTY precision
                </label>
                <div className="w-[108px]">
                  <select
                    value={posCalc.qtyPrecision ?? 'Default'}
                    onChange={(e) =>
                      onUpdate(item.id, {
                        positionCalc: {
                          ...posCalc,
                          qtyPrecision: e.target.value as QtyPrecisionOption,
                        },
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-[6px] bg-slate-50 dark:bg-[#131722] border border-slate-200 dark:border-[#2A2E39] text-slate-900 dark:text-[#D1D4DC] focus:outline-none focus:border-[#2962FF]"
                  >
                    {QTY_PRECISIONS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {isPosition && tab === 'style' && (
            <div className="space-y-3.5">
              {/* Lines */}
              <div className="grid grid-cols-[105px_1fr] items-center gap-2 relative" data-modal-popover>
                <span className="text-[12.5px] text-slate-600 dark:text-[#B2B5BE]">Lines</span>
                <div>
                  <button
                    type="button"
                    onClick={() => setOpenPopover((p) => (p === 'lines' ? null : 'lines'))}
                    className="inline-flex items-center gap-2 px-2 py-1 rounded-[6px] border border-slate-200 dark:border-[#2A2E39] bg-slate-50 dark:bg-[#131722] hover:border-[#2962FF] cursor-pointer"
                  >
                    <span
                      className="w-5 h-5 rounded-[4px] border border-white/15"
                      style={{ backgroundColor: posLineColor, opacity: posLineOpacity }}
                    />
                    <span
                      className="w-9 h-[2px]"
                      style={{ backgroundColor: posLineColor, opacity: posLineOpacity }}
                    />
                  </button>
                  {openPopover === 'lines' && (
                    <div className="absolute left-[105px] top-9 z-40 w-56 p-3 rounded-lg bg-white dark:bg-[#1E222D] border border-slate-200 dark:border-[#363A45] shadow-xl space-y-2.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {['#94A3B8', '#E6ECF5', '#2962FF', '#089981', '#F23645', '#F59E0B'].map(
                          (c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => onUpdate(item.id, { posLineColor: c })}
                              style={{ backgroundColor: c }}
                              className={`w-5 h-5 rounded-sm border cursor-pointer ${
                                posLineColor.toUpperCase() === c
                                  ? 'ring-2 ring-[#2962FF] border-white'
                                  : 'border-slate-500/40'
                              }`}
                            />
                          )
                        )}
                        <input
                          type="color"
                          value={posLineColor}
                          onChange={(e) =>
                            onUpdate(item.id, { posLineColor: e.target.value.toUpperCase() })
                          }
                          className="w-5 h-5 p-0 border-0 bg-transparent cursor-pointer"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-slate-400">Opacity</span>
                        <input
                          type="range"
                          min={5}
                          max={100}
                          value={Math.round(posLineOpacity * 100)}
                          onChange={(e) =>
                            onUpdate(item.id, { posLineOpacity: Number(e.target.value) / 100 })
                          }
                          className="flex-1 accent-[#2962FF] cursor-pointer"
                        />
                        <span className="text-[11px] font-mono w-8 text-right text-slate-300">
                          {Math.round(posLineOpacity * 100)}%
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4].map((w) => (
                          <button
                            key={w}
                            type="button"
                            onClick={() => onUpdate(item.id, { lineWidth: w })}
                            className={`flex-1 py-1 text-[11px] font-mono rounded cursor-pointer ${
                              item.lineWidth === w
                                ? 'bg-[#2962FF] text-white'
                                : 'bg-slate-100 dark:bg-[#131722] text-slate-600 dark:text-[#B2B5BE]'
                            }`}
                          >
                            {w}px
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1">
                        {(['solid', 'dashed', 'dotted'] as DrawingLineStyle[]).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => onUpdate(item.id, { lineStyle: st })}
                            className={`flex-1 py-1 text-[11px] capitalize rounded cursor-pointer ${
                              lineStyle === st
                                ? 'bg-[#2962FF] text-white'
                                : 'bg-slate-100 dark:bg-[#131722] text-slate-600 dark:text-[#B2B5BE]'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Stop color */}
              <div className="grid grid-cols-[105px_1fr] items-center gap-2 relative" data-modal-popover>
                <span className="text-[12.5px] text-slate-600 dark:text-[#B2B5BE]">
                  Stop color
                </span>
                <div>
                  <button
                    type="button"
                    onClick={() => setOpenPopover((p) => (p === 'stopColor' ? null : 'stopColor'))}
                    className="w-8 h-8 rounded-[6px] border border-slate-200 dark:border-[#2A2E39] p-1 bg-slate-50 dark:bg-[#131722] hover:border-[#2962FF] cursor-pointer flex items-center justify-center"
                  >
                    <span
                      className="w-full h-full rounded-[3px] relative overflow-hidden"
                      style={{
                        backgroundImage:
                          'linear-gradient(45deg, #2a2e39 25%, transparent 25%), linear-gradient(-45deg, #2a2e39 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #2a2e39 75%), linear-gradient(-45deg, transparent 75%, #2a2e39 75%)',
                        backgroundSize: '8px 8px',
                        backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0',
                      }}
                    >
                      <span
                        className="absolute inset-0"
                        style={{ backgroundColor: posStopColor, opacity: Math.max(0.25, posStopOpacity) }}
                      />
                    </span>
                  </button>
                  {openPopover === 'stopColor' && (
                    <div className="absolute left-[105px] top-9 z-40 w-52 p-3 rounded-lg bg-white dark:bg-[#1E222D] border border-slate-200 dark:border-[#363A45] shadow-xl space-y-2.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {['#DF2938', '#F23645', '#EF4444', '#F97316', '#E11D48'].map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => onUpdate(item.id, { posStopColor: c })}
                            style={{ backgroundColor: c }}
                            className={`w-5 h-5 rounded-sm border cursor-pointer ${
                              posStopColor.toUpperCase() === c
                                ? 'ring-2 ring-[#2962FF] border-white'
                                : 'border-slate-500/40'
                            }`}
                          />
                        ))}
                        <input
                          type="color"
                          value={posStopColor}
                          onChange={(e) =>
                            onUpdate(item.id, { posStopColor: e.target.value.toUpperCase() })
                          }
                          className="w-5 h-5 p-0 border-0 bg-transparent cursor-pointer"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-slate-400">Opacity</span>
                        <input
                          type="range"
                          min={5}
                          max={80}
                          value={Math.round(posStopOpacity * 100)}
                          onChange={(e) =>
                            onUpdate(item.id, { posStopOpacity: Number(e.target.value) / 100 })
                          }
                          className="flex-1 accent-[#2962FF] cursor-pointer"
                        />
                        <span className="text-[11px] font-mono w-8 text-right text-slate-300">
                          {Math.round(posStopOpacity * 100)}%
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Target color */}
              <div className="grid grid-cols-[105px_1fr] items-center gap-2 relative" data-modal-popover>
                <span className="text-[12.5px] text-slate-600 dark:text-[#B2B5BE]">
                  Target color
                </span>
                <div>
                  <button
                    type="button"
                    onClick={() =>
                      setOpenPopover((p) => (p === 'targetColor' ? null : 'targetColor'))
                    }
                    className="w-8 h-8 rounded-[6px] border border-slate-200 dark:border-[#2A2E39] p-1 bg-slate-50 dark:bg-[#131722] hover:border-[#2962FF] cursor-pointer flex items-center justify-center"
                  >
                    <span
                      className="w-full h-full rounded-[3px] relative overflow-hidden"
                      style={{
                        backgroundImage:
                          'linear-gradient(45deg, #2a2e39 25%, transparent 25%), linear-gradient(-45deg, #2a2e39 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #2a2e39 75%), linear-gradient(-45deg, transparent 75%, #2a2e39 75%)',
                        backgroundSize: '8px 8px',
                        backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0',
                      }}
                    >
                      <span
                        className="absolute inset-0"
                        style={{
                          backgroundColor: posTargetColor,
                          opacity: Math.max(0.25, posTargetOpacity),
                        }}
                      />
                    </span>
                  </button>
                  {openPopover === 'targetColor' && (
                    <div className="absolute left-[105px] top-9 z-40 w-52 p-3 rounded-lg bg-white dark:bg-[#1E222D] border border-slate-200 dark:border-[#363A45] shadow-xl space-y-2.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {['#089981', '#0D9D84', '#10B981', '#2962FF', '#06B6D4'].map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => onUpdate(item.id, { posTargetColor: c })}
                            style={{ backgroundColor: c }}
                            className={`w-5 h-5 rounded-sm border cursor-pointer ${
                              posTargetColor.toUpperCase() === c
                                ? 'ring-2 ring-[#2962FF] border-white'
                                : 'border-slate-500/40'
                            }`}
                          />
                        ))}
                        <input
                          type="color"
                          value={posTargetColor}
                          onChange={(e) =>
                            onUpdate(item.id, { posTargetColor: e.target.value.toUpperCase() })
                          }
                          className="w-5 h-5 p-0 border-0 bg-transparent cursor-pointer"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-slate-400">Opacity</span>
                        <input
                          type="range"
                          min={5}
                          max={80}
                          value={Math.round(posTargetOpacity * 100)}
                          onChange={(e) =>
                            onUpdate(item.id, { posTargetOpacity: Number(e.target.value) / 100 })
                          }
                          className="flex-1 accent-[#2962FF] cursor-pointer"
                        />
                        <span className="text-[11px] font-mono w-8 text-right text-slate-300">
                          {Math.round(posTargetOpacity * 100)}%
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Text color & font size */}
              <div className="grid grid-cols-[105px_1fr] items-center gap-2 relative" data-modal-popover>
                <span className="text-[12.5px] text-slate-600 dark:text-[#B2B5BE]">Text</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setOpenPopover((p) => (p === 'textColor' ? null : 'textColor'))
                    }
                    className="w-8 h-8 rounded-[6px] border border-slate-200 dark:border-[#2A2E39] p-1 bg-slate-50 dark:bg-[#131722] hover:border-[#2962FF] cursor-pointer flex items-center justify-center"
                  >
                    <span
                      className="w-full h-full rounded-[3px]"
                      style={{ backgroundColor: posTextColor }}
                    />
                  </button>
                  {openPopover === 'textColor' && (
                    <div className="absolute left-[105px] top-9 z-40 w-44 p-2.5 rounded-lg bg-white dark:bg-[#1E222D] border border-slate-200 dark:border-[#363A45] shadow-xl flex items-center gap-1.5 flex-wrap">
                      {['#0B0E14', '#FFFFFF', '#E6ECF5', '#94A3B8', '#0F172A'].map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => {
                            onUpdate(item.id, { posTextColor: c });
                            setOpenPopover(null);
                          }}
                          style={{ backgroundColor: c }}
                          className={`w-5 h-5 rounded-sm border cursor-pointer ${
                            posTextColor.toUpperCase() === c
                              ? 'ring-2 ring-[#2962FF] border-white'
                              : 'border-slate-500/40'
                          }`}
                        />
                      ))}
                      <input
                        type="color"
                        value={posTextColor}
                        onChange={(e) =>
                          onUpdate(item.id, { posTextColor: e.target.value.toUpperCase() })
                        }
                        className="w-5 h-5 p-0 border-0 bg-transparent cursor-pointer"
                      />
                    </div>
                  )}
                  <select
                    value={posFontSize}
                    onChange={(e) =>
                      onUpdate(item.id, { posFontSize: Number(e.target.value) })
                    }
                    className="w-24 px-2.5 py-1.5 text-xs rounded-[6px] bg-slate-50 dark:bg-[#131722] border border-slate-200 dark:border-[#2A2E39] text-slate-900 dark:text-[#D1D4DC] focus:outline-none focus:border-[#2962FF]"
                  >
                    {[10, 11, 12, 13, 14, 16, 18, 20, 24].map((sz) => (
                      <option key={sz} value={sz}>
                        {sz}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Price labels */}
              <div className="pt-0.5">
                <label className="inline-flex items-center gap-2.5 text-[12.5px] text-slate-700 dark:text-[#D1D4DC] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={item.posShowPriceLabels !== false}
                    onChange={(e) =>
                      onUpdate(item.id, { posShowPriceLabels: e.target.checked })
                    }
                    className="w-4 h-4 rounded accent-white dark:accent-[#E6ECF5]"
                  />
                  <span>Price labels</span>
                </label>
              </div>

              {/* INFO section */}
              <div className="pt-2 space-y-3">
                <div className="text-[10.5px] font-medium uppercase tracking-wider text-slate-400 dark:text-[#787B86]">
                  INFO
                </div>

                {/* Stats multi-select dropdown */}
                <div
                  className="grid grid-cols-[105px_minmax(0,1fr)] items-center gap-2 relative"
                  data-modal-popover
                >
                  <span className="text-[12.5px] text-slate-600 dark:text-[#B2B5BE]">Stats</span>
                  <div className="relative min-w-0 w-full max-w-[210px]">
                    <button
                      ref={statsBtnRef}
                      type="button"
                      onClick={() => {
                        if (openPopover === 'stats') {
                          setOpenPopover(null);
                          return;
                        }
                        const rect = statsBtnRef.current?.getBoundingClientRect();
                        if (rect) {
                          setStatsAnchor({
                            left: rect.left,
                            bottom: window.innerHeight - rect.top + 4,
                            width: Math.max(210, rect.width),
                          });
                        }
                        setOpenPopover('stats');
                      }}
                      className="w-full min-w-0 overflow-hidden flex items-center justify-between gap-2 px-3 py-1.5 text-xs rounded-[6px] bg-slate-50 dark:bg-[#131722] border border-slate-200 dark:border-[#2A2E39] text-slate-900 dark:text-[#D1D4DC] hover:border-[#2962FF] cursor-pointer"
                    >
                      <span className="min-w-0 flex-1 text-left truncate">
                        {selectedStatsSummary || 'None selected'}
                      </span>
                      <ChevronDown className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                    </button>

                    {openPopover === 'stats' && statsAnchor && (
                      <div
                        style={{
                          position: 'fixed',
                          left: statsAnchor.left,
                          bottom: statsAnchor.bottom,
                          width: statsAnchor.width,
                          maxHeight: `${Math.max(160, Math.min(390, window.innerHeight - statsAnchor.bottom - 12))}px`,
                        }}
                        className="z-[60] overflow-y-auto py-1.5 rounded-lg bg-white dark:bg-[#1E222D] border border-slate-200 dark:border-[#363A45] shadow-2xl"
                      >
                        {STATS_OPTIONS.map((opt) => (
                          <label
                            key={opt.key}
                            className="flex items-center gap-2.5 px-3 py-1.5 text-[12.5px] text-slate-700 dark:text-[#D1D4DC] hover:bg-slate-100 dark:hover:bg-[#2A2E39] cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={posStats[opt.key]}
                              onChange={(e) =>
                                onUpdate(item.id, {
                                  posStatsVisibility: {
                                    ...posStats,
                                    [opt.key]: e.target.checked,
                                  },
                                })
                              }
                              className="w-3.5 h-3.5 rounded accent-[#2962FF]"
                            />
                            <span>{opt.label}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Compact stats mode */}
                <div>
                  <label className="inline-flex items-center gap-2.5 text-[12.5px] text-slate-700 dark:text-[#D1D4DC] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(item.posCompactStats)}
                      onChange={(e) =>
                        onUpdate(item.id, { posCompactStats: e.target.checked })
                      }
                      className="w-4 h-4 rounded accent-[#2962FF]"
                    />
                    <span>Compact stats mode</span>
                  </label>
                </div>

                {/* Always show stats */}
                <div>
                  <label className="inline-flex items-center gap-2.5 text-[12.5px] text-slate-700 dark:text-[#D1D4DC] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(item.posAlwaysShowStats)}
                      onChange={(e) =>
                        onUpdate(item.id, { posAlwaysShowStats: e.target.checked })
                      }
                      className="w-4 h-4 rounded accent-[#2962FF]"
                    />
                    <span>Always show stats</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {!isPosition && tab === 'style' && (
            <>
              {/* Label / Name */}
              <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                <label className="text-xs font-medium text-slate-600 dark:text-[#9AA5B8]">
                  Object Label
                </label>
                <input
                  type="text"
                  value={item.name ?? ''}
                  onChange={(e) => onUpdate(item.id, { name: e.target.value })}
                  placeholder={DRAWING_TOOL_LABELS[item.type]}
                  className="sm:col-span-2 px-2.5 py-1.5 text-xs rounded bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#1E2634] text-slate-900 dark:text-[#E6ECF5] focus:outline-none focus:border-[#2962FF]"
                />
              </div>

              {/* Text content for Text / Callout */}
              {isTextLike && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                    <label className="text-xs font-medium text-slate-600 dark:text-[#9AA5B8]">
                      Annotation Text
                    </label>
                    <input
                      type="text"
                      value={item.text ?? ''}
                      onChange={(e) => onUpdate(item.id, { text: e.target.value })}
                      className="sm:col-span-2 px-2.5 py-1.5 text-xs rounded bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#1E2634] text-slate-900 dark:text-[#E6ECF5] focus:outline-none focus:border-[#2962FF]"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                    <label className="text-xs font-medium text-slate-600 dark:text-[#9AA5B8]">
                      Font Size & Box
                    </label>
                    <div className="sm:col-span-2 flex items-center justify-between gap-3">
                      <select
                        value={item.fontSize ?? (item.type === 'callout' ? 12 : 13)}
                        onChange={(e) =>
                          onUpdate(item.id, { fontSize: Number(e.target.value) })
                        }
                        className="px-2.5 py-1 text-xs rounded bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#1E2634] text-slate-900 dark:text-[#E6ECF5]"
                      >
                        {[11, 12, 13, 14, 16, 18, 20].map((sz) => (
                          <option key={sz} value={sz}>
                            {sz}px
                          </option>
                        ))}
                      </select>
                      {item.type === 'text' && (
                        <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-[#CBD5E1] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(item.showBackground)}
                            onChange={(e) =>
                              onUpdate(item.id, { showBackground: e.target.checked })
                            }
                            className="accent-[#2962FF]"
                          />
                          <span>Background box</span>
                        </label>
                      )}
                    </div>
                  </div>
                </>
              )}

              {/* Color Swatches & Picker */}
              {!isPosition && (
                <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                  <span className="text-xs font-medium text-slate-600 dark:text-[#9AA5B8]">
                    Color
                  </span>
                  <div className="sm:col-span-2 flex items-center gap-2 flex-wrap">
                    {SWATCHES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => onUpdate(item.id, { color: c })}
                        style={{ backgroundColor: c }}
                        aria-label={`Color ${c}`}
                        className={`w-5 h-5 rounded-full border cursor-pointer ${
                          item.color.toUpperCase() === c
                            ? 'ring-2 ring-[#2962FF] border-white dark:border-[#0B0E14]'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      />
                    ))}
                    <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-slate-200 dark:border-[#252E3F] bg-slate-50 dark:bg-[#0B0E14] cursor-pointer text-[11px] font-mono text-slate-700 dark:text-[#CBD5E1]">
                      <span
                        className="w-3 h-3 rounded-xs"
                        style={{ backgroundColor: item.color }}
                      />
                      <span>Custom</span>
                      <input
                        type="color"
                        value={item.color}
                        onChange={(e) => onUpdate(item.id, { color: e.target.value.toUpperCase() })}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* Width & Line Style */}
              {isLineLike && (
                <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                  <span className="text-xs font-medium text-slate-600 dark:text-[#9AA5B8]">
                    Stroke & Style
                  </span>
                  <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#0B0E14] p-0.5 rounded border border-slate-200 dark:border-[#1E2634]">
                      {[1, 2, 3, 4].map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => onUpdate(item.id, { lineWidth: w })}
                          className={`px-2 py-1 text-[11px] font-mono rounded-sm cursor-pointer ${
                            item.lineWidth === w
                              ? 'bg-[#2962FF] text-white'
                              : 'text-slate-600 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {w}px
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#0B0E14] p-0.5 rounded border border-slate-200 dark:border-[#1E2634]">
                      {(['solid', 'dashed', 'dotted'] as DrawingLineStyle[]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => onUpdate(item.id, { lineStyle: st })}
                          className={`px-2 py-1 text-[11px] capitalize rounded-sm cursor-pointer ${
                            lineStyle === st
                              ? 'bg-[#2962FF] text-white'
                              : 'text-slate-600 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Opacity */}
              <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                <span className="text-xs font-medium text-slate-600 dark:text-[#9AA5B8]">
                  Opacity
                </span>
                <div className="sm:col-span-2 flex items-center gap-3">
                  <input
                    type="range"
                    min={15}
                    max={100}
                    step={5}
                    value={Math.round(opacity * 100)}
                    onChange={(e) => onUpdate(item.id, { opacity: Number(e.target.value) / 100 })}
                    className="flex-1 accent-[#2962FF] cursor-pointer"
                  />
                  <span className="w-10 text-right text-xs font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                    {Math.round(opacity * 100)}%
                  </span>
                </div>
              </div>

              {/* Extend Left / Right */}
              {canExtend && (
                <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                  <span className="text-xs font-medium text-slate-600 dark:text-[#9AA5B8]">
                    Extension
                  </span>
                  <div className="sm:col-span-2 flex items-center gap-5">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-[#CBD5E1] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(item.extendLeft)}
                        onChange={(e) => onUpdate(item.id, { extendLeft: e.target.checked })}
                        className="accent-[#2962FF]"
                      />
                      <span>Extend Left</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-[#CBD5E1] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(item.extendRight)}
                        onChange={(e) => onUpdate(item.id, { extendRight: e.target.checked })}
                        className="accent-[#2962FF]"
                      />
                      <span>Extend Right</span>
                    </label>
                  </div>
                </div>
              )}

              {/* Rectangle specifics */}
              {item.type === 'rectangle' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                    <span className="text-xs font-medium text-slate-600 dark:text-[#9AA5B8]">
                      Fill Opacity
                    </span>
                    <div className="sm:col-span-2 flex items-center gap-3">
                      <input
                        type="range"
                        min={0}
                        max={50}
                        step={2}
                        value={Math.round((item.fillOpacity ?? 0.14) * 100)}
                        onChange={(e) =>
                          onUpdate(item.id, { fillOpacity: Number(e.target.value) / 100 })
                        }
                        className="flex-1 accent-[#2962FF] cursor-pointer"
                      />
                      <span className="w-10 text-right text-xs font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1]">
                        {Math.round((item.fillOpacity ?? 0.14) * 100)}%
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                    <span className="text-xs font-medium text-slate-600 dark:text-[#9AA5B8]">
                      Zone Options
                    </span>
                    <label className="sm:col-span-2 inline-flex items-center gap-2 text-xs text-slate-700 dark:text-[#CBD5E1] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(item.showMidline)}
                        onChange={(e) => onUpdate(item.id, { showMidline: e.target.checked })}
                        className="accent-[#2962FF]"
                      />
                      <span>Show 50% Midline (Equilibrium)</span>
                    </label>
                  </div>
                </>
              )}

              {/* Exact Price Coordinate for Horizontal Line / Ray */}
              {(item.type === 'horizontal' || item.type === 'horizontal_ray') && (
                <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                  <label className="text-xs font-medium text-slate-600 dark:text-[#9AA5B8]">
                    Price Level
                  </label>
                  <input
                    type="number"
                    step={spec.minMove}
                    value={Number(item.points[0]?.price.toFixed(spec.decimals) ?? 0)}
                    onChange={(e) => updatePointPrice(0, e.target.value)}
                    className="sm:col-span-2 px-2.5 py-1.5 text-xs font-mono tabular-nums rounded bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#1E2634] text-slate-900 dark:text-[#E6ECF5] focus:outline-none focus:border-[#2962FF]"
                  />
                </div>
              )}

              {/* Fibonacci Levels & Display Settings */}
              {item.type === 'fib' && (
                <div className="pt-2 border-t border-slate-200 dark:border-[#1E2634] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800 dark:text-[#E6ECF5]">
                      Fibonacci Levels
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-[#9AA5B8] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={item.fibShowBg !== false}
                        onChange={(e) => onUpdate(item.id, { fibShowBg: e.target.checked })}
                        className="accent-[#2962FF]"
                      />
                      <span>Background fill</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {fibLevels.map((lvlCfg, idx) => (
                      <div
                        key={lvlCfg.level}
                        className="flex items-center gap-2 px-2.5 py-1.5 rounded border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0B0E14]"
                      >
                        <label className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-800 dark:text-[#E6ECF5] cursor-pointer shrink-0 min-w-[60px]">
                          <input
                            type="checkbox"
                            checked={lvlCfg.enabled}
                            onChange={(e) => {
                              const next = fibLevels.map((l, i) =>
                                i === idx ? { ...l, enabled: e.target.checked } : l
                              );
                              onUpdate(item.id, { fibLevels: next });
                            }}
                            className="accent-[#2962FF]"
                          />
                          <span>{lvlCfg.level}</span>
                        </label>
                        <input
                          type="text"
                          value={lvlCfg.text ?? ''}
                          onChange={(e) => {
                            const next = fibLevels.map((l, i) =>
                              i === idx ? { ...l, text: e.target.value } : l
                            );
                            onUpdate(item.id, { fibLevels: next });
                          }}
                          placeholder="Text"
                          className="flex-1 min-w-0 px-1.5 py-0.5 text-[11px] rounded bg-white dark:bg-[#111620] border border-slate-200 dark:border-[#1E2634] text-slate-800 dark:text-[#CBD5E1] placeholder:text-slate-400 dark:placeholder:text-[#5E6A7D] focus:outline-none focus:border-[#2962FF]"
                        />
                        <input
                          type="color"
                          value={lvlCfg.color ?? item.color}
                          onChange={(e) => {
                            const next = fibLevels.map((l, i) =>
                              i === idx ? { ...l, color: e.target.value.toUpperCase() } : l
                            );
                            onUpdate(item.id, { fibLevels: next });
                          }}
                          title={`Color for ${lvlCfg.level}`}
                          className="w-4 h-4 rounded cursor-pointer bg-transparent border-0 p-0 shrink-0"
                        />
                      </div>
                    ))}
                  </div>

                  {/* TradingView-style Fib display options */}
                  <div className="pt-2 border-t border-slate-200 dark:border-[#1E2634] space-y-2.5">
                    {/* Trend line */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-[#CBD5E1] cursor-pointer sm:col-span-3">
                        <input
                          type="checkbox"
                          checked={item.fibShowTrendline !== false}
                          onChange={(e) =>
                            onUpdate(item.id, { fibShowTrendline: e.target.checked })
                          }
                          className="accent-[#2962FF]"
                        />
                        <span>Trend line</span>
                      </label>
                    </div>

                    {/* Reverse */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-[#CBD5E1] cursor-pointer sm:col-span-3">
                        <input
                          type="checkbox"
                          checked={Boolean(item.fibReverse)}
                          onChange={(e) => onUpdate(item.id, { fibReverse: e.target.checked })}
                          className="accent-[#2962FF]"
                        />
                        <span>Reverse</span>
                      </label>
                    </div>

                    {/* Prices */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-[#CBD5E1] cursor-pointer sm:col-span-3">
                        <input
                          type="checkbox"
                          checked={item.fibShowPrices !== false}
                          onChange={(e) => onUpdate(item.id, { fibShowPrices: e.target.checked })}
                          className="accent-[#2962FF]"
                        />
                        <span>Prices</span>
                      </label>
                    </div>

                    {/* Levels + Values/Percent */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-[#CBD5E1] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={item.fibShowLevels !== false}
                          onChange={(e) => onUpdate(item.id, { fibShowLevels: e.target.checked })}
                          className="accent-[#2962FF]"
                        />
                        <span>Levels</span>
                      </label>
                      <div className="sm:col-span-2 flex items-center gap-2">
                        <select
                          value={item.fibLevelsMode ?? 'values'}
                          disabled={item.fibShowLevels === false}
                          onChange={(e) =>
                            onUpdate(item.id, { fibLevelsMode: e.target.value as FibLevelsMode })
                          }
                          className="w-32 px-2.5 py-1.5 text-xs rounded bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#1E2634] text-slate-900 dark:text-[#E6ECF5] disabled:opacity-50"
                        >
                          <option value="values">Values</option>
                          <option value="percent">Percent</option>
                        </select>
                      </div>
                    </div>

                    {/* Labels alignment */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                      <span className="text-xs text-slate-700 dark:text-[#CBD5E1]">Labels</span>
                      <div className="sm:col-span-2 flex items-center gap-2">
                        <select
                          value={item.fibLabelsAlignH ?? 'left'}
                          onChange={(e) =>
                            onUpdate(item.id, { fibLabelsAlignH: e.target.value as FibAlignH })
                          }
                          className="w-32 px-2.5 py-1.5 text-xs rounded bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#1E2634] text-slate-900 dark:text-[#E6ECF5]"
                        >
                          <option value="left">Left</option>
                          <option value="center">Center</option>
                          <option value="right">Right</option>
                        </select>
                        <select
                          value={item.fibLabelsAlignV ?? 'top'}
                          onChange={(e) =>
                            onUpdate(item.id, { fibLabelsAlignV: e.target.value as FibAlignV })
                          }
                          className="w-32 px-2.5 py-1.5 text-xs rounded bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#1E2634] text-slate-900 dark:text-[#E6ECF5]"
                        >
                          <option value="top">Top</option>
                          <option value="middle">Middle</option>
                          <option value="bottom">Bottom</option>
                        </select>
                      </div>
                    </div>

                    {/* Text toggle & alignment */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-[#CBD5E1] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={item.fibShowText !== false}
                          onChange={(e) => onUpdate(item.id, { fibShowText: e.target.checked })}
                          className="accent-[#2962FF]"
                        />
                        <span>Text</span>
                      </label>
                      <div className="sm:col-span-2 flex items-center gap-2">
                        <select
                          value={item.fibTextAlignH ?? 'center'}
                          disabled={item.fibShowText === false}
                          onChange={(e) =>
                            onUpdate(item.id, { fibTextAlignH: e.target.value as FibAlignH })
                          }
                          className="w-32 px-2.5 py-1.5 text-xs rounded bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#1E2634] text-slate-900 dark:text-[#E6ECF5] disabled:opacity-50"
                        >
                          <option value="left">Left</option>
                          <option value="center">Center</option>
                          <option value="right">Right</option>
                        </select>
                        <select
                          value={item.fibTextAlignV ?? 'middle'}
                          disabled={item.fibShowText === false}
                          onChange={(e) =>
                            onUpdate(item.id, { fibTextAlignV: e.target.value as FibAlignV })
                          }
                          className="w-32 px-2.5 py-1.5 text-xs rounded bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#1E2634] text-slate-900 dark:text-[#E6ECF5] disabled:opacity-50"
                        >
                          <option value="top">Top</option>
                          <option value="middle">Middle</option>
                          <option value="bottom">Bottom</option>
                        </select>
                      </div>
                    </div>

                    {/* Font size */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                      <span className="text-xs text-slate-700 dark:text-[#CBD5E1]">Font size</span>
                      <div className="sm:col-span-2 flex items-center gap-2">
                        <select
                          value={item.fibFontSize ?? 12}
                          onChange={(e) =>
                            onUpdate(item.id, { fibFontSize: Number(e.target.value) })
                          }
                          className="w-32 px-2.5 py-1.5 text-xs rounded bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#1E2634] text-slate-900 dark:text-[#E6ECF5]"
                        >
                          {[10, 11, 12, 13, 14, 16, 18, 20, 24].map((sz) => (
                            <option key={sz} value={sz}>
                              {sz}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {isPosition && item.points.length >= 3 && (
                <div className="text-xs text-slate-500 dark:text-[#8693A6]">
                  Position inputs and styles are in the Inputs and Style tabs.
                </div>
              )}
            </>
          )}

          {tab === 'visibility' && (
            <div className="space-y-3">
              <div
                onClick={() =>
                  onUpdate(item.id, {
                    visibleTimeframes: allTimeframesVisible ? [TIMEFRAMES[0].id] : undefined,
                  })
                }
                className="flex items-center justify-between p-3 rounded border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0B0E14] cursor-pointer"
              >
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-[#E6ECF5]">
                    Visible on All Timeframes
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-[#8693A6]">
                    Sync this drawing across every timeframe for {spec.symbol}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={allTimeframesVisible}
                  onChange={() => {}}
                  className="accent-[#2962FF] w-4 h-4 pointer-events-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                {TIMEFRAMES.map((tf) => {
                  const checked =
                    allTimeframesVisible ||
                    (item.visibleTimeframes?.includes(tf.id) ?? false);
                  return (
                    <button
                      key={tf.id}
                      type="button"
                      onClick={() => toggleTimeframe(tf.id)}
                      className={`flex items-center justify-between px-3 py-2 rounded border text-xs font-mono cursor-pointer transition-colors ${
                        checked
                          ? 'border-[#2962FF]/50 bg-[#2962FF]/10 text-[#2962FF] dark:text-[#6694FF]'
                          : 'border-slate-200 dark:border-[#1E2634] text-slate-500 dark:text-[#8693A6] hover:bg-slate-50 dark:hover:bg-[#18202E]'
                      }`}
                    >
                      <span>{tf.label}</span>
                      <span>{checked ? 'On' : 'Off'}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        {isPosition ? (
          <div className="flex items-center justify-between px-4 py-3 border-t border-slate-200 dark:border-[#2A2E39] bg-white dark:bg-[#131722] rounded-b-lg">
            <div className="relative" data-modal-popover>
              <button
                type="button"
                onClick={() => setOpenPopover((p) => (p === 'template' ? null : 'template'))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] border border-slate-200 dark:border-[#2A2E39] text-xs font-medium text-slate-700 dark:text-[#D1D4DC] hover:bg-slate-100 dark:hover:bg-[#1E222D] cursor-pointer"
              >
                <span>Template</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              {openPopover === 'template' && (
                <div className="absolute left-0 bottom-9 z-50 w-40 py-1 rounded-lg bg-white dark:bg-[#1E222D] border border-slate-200 dark:border-[#363A45] shadow-xl">
                  <button
                    type="button"
                    onClick={() => {
                      onUpdate(item.id, {
                        positionCalc: { ...DEFAULT_POSITION_CALC },
                        posLineColor: '#94A3B8',
                        posLineOpacity: 0.85,
                        lineWidth: 1,
                        lineStyle: 'solid',
                        posStopColor: '#DF2938',
                        posStopOpacity: 0.22,
                        posTargetColor: '#089981',
                        posTargetOpacity: 0.16,
                        posTextColor: '#0B0E14',
                        posFontSize: 12,
                        posShowPriceLabels: true,
                        posStatsVisibility: { ...DEFAULT_POSITION_STATS },
                        posCompactStats: false,
                        posAlwaysShowStats: false,
                      });
                      setOpenPopover(null);
                    }}
                    className="w-full text-left px-3 py-1.5 text-xs text-slate-700 dark:text-[#D1D4DC] hover:bg-slate-100 dark:hover:bg-[#2A2E39] cursor-pointer"
                  >
                    Apply defaults
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCancel}
                className="px-4 py-1.5 rounded-[6px] border border-slate-200 dark:border-[#2A2E39] text-xs font-semibold text-slate-700 dark:text-[#D1D4DC] hover:bg-slate-100 dark:hover:bg-[#1E222D] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 rounded-[6px] text-xs font-semibold bg-slate-900 dark:bg-white text-white dark:text-[#131722] hover:opacity-90 transition-opacity cursor-pointer"
              >
                Ok
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-end px-4 py-2.5 border-t border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0D1119]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded text-xs font-semibold bg-[#2962FF] text-white hover:bg-[#1E53E5] transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
