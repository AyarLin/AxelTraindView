import { Copy, Eye, EyeOff, Lock, SlidersHorizontal, Trash2, Unlock, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  DEFAULT_FIB_LEVELS,
  DEFAULT_POSITION_CALC,
  DRAWING_TOOL_LABELS,
  type DrawingItem,
  type DrawingLineStyle,
  type FibAlignH,
  type FibAlignV,
  type FibLevelConfig,
  type FibLevelsMode,
} from '../types/drawings';
import { TIMEFRAMES, type InstrumentSpec, type TimeframeId } from '../types/forex';
import { computePositionMetrics } from '../utils/drawingUtils';

type PropTab = 'style' | 'visibility';

interface DrawingSettingsModalProps {
  item: DrawingItem | null;
  spec: InstrumentSpec;
  onUpdate: (id: string, patch: Partial<DrawingItem>) => void;
  onClone: (id: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

const SWATCHES = ['#E6ECF5', '#2962FF', '#089981', '#F23645', '#F59E0B', '#A855F7', '#06B6D4'];

export function DrawingSettingsModal({
  item,
  spec,
  onUpdate,
  onClone,
  onDelete,
  onClose,
}: DrawingSettingsModalProps) {
  const [tab, setTab] = useState<PropTab>('style');

  useEffect(() => {
    setTab('style');
  }, [item?.id]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const isPosition = item.type === 'long' || item.type === 'short';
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
  const posCalc = item.positionCalc ?? DEFAULT_POSITION_CALC;
  const metrics = isPosition ? computePositionMetrics(item, spec) : null;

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
      <div className="w-full max-w-lg bg-white dark:bg-[#111620] border border-slate-200 dark:border-[#1E2634] rounded-lg shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-[#1E2634]">
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="w-4 h-4 text-[#2962FF] shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#E6ECF5] truncate">
              {item.name || DRAWING_TOOL_LABELS[item.type]} Settings
            </h2>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onUpdate(item.id, { locked: !item.locked })}
              title={item.locked ? 'Unlock' : 'Lock'}
              className={`p-1.5 rounded cursor-pointer ${
                item.locked
                  ? 'text-[#2962FF] bg-[#2962FF]/10'
                  : 'text-slate-500 dark:text-[#8693A6] hover:bg-slate-100 dark:hover:bg-[#18202E]'
              }`}
            >
              {item.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => onUpdate(item.id, { hidden: !item.hidden })}
              title={item.hidden ? 'Show' : 'Hide'}
              className="p-1.5 rounded text-slate-500 dark:text-[#8693A6] hover:bg-slate-100 dark:hover:bg-[#18202E] cursor-pointer"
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
              className="p-1.5 rounded text-slate-500 dark:text-[#8693A6] hover:bg-slate-100 dark:hover:bg-[#18202E] cursor-pointer"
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
        <div className="flex items-center gap-1 px-4 pt-2.5 border-b border-slate-200 dark:border-[#1E2634]">
          {(
            [
              { id: 'style', label: isPosition ? 'Style & Risk Calc' : 'Style & Coordinates' },
              { id: 'visibility', label: 'Timeframe Visibility' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                tab === t.id
                  ? 'border-[#2962FF] text-[#2962FF] dark:text-[#6694FF]'
                  : 'border-transparent text-slate-500 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-[#E6ECF5]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto space-y-4">
          {tab === 'style' && (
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

              {/* Long / Short Exact Prices & Lot Size Calculator */}
              {isPosition && item.points.length >= 3 && (
                <div className="pt-2 border-t border-slate-200 dark:border-[#1E2634] space-y-3">
                  <div className="text-xs font-semibold text-slate-800 dark:text-[#E6ECF5]">
                    Price Levels
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-[#8693A6] mb-1">
                        Entry
                      </label>
                      <input
                        type="number"
                        step={spec.minMove}
                        value={Number(item.points[0].price.toFixed(spec.decimals))}
                        onChange={(e) => updatePointPrice(0, e.target.value)}
                        className="w-full px-2 py-1.5 text-xs font-mono tabular-nums rounded bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#1E2634] text-slate-900 dark:text-[#E6ECF5] focus:outline-none focus:border-[#2962FF]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#089981] mb-1">
                        Take Profit
                      </label>
                      <input
                        type="number"
                        step={spec.minMove}
                        value={Number(item.points[1].price.toFixed(spec.decimals))}
                        onChange={(e) => updatePointPrice(1, e.target.value)}
                        className="w-full px-2 py-1.5 text-xs font-mono tabular-nums rounded bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#1E2634] text-slate-900 dark:text-[#E6ECF5] focus:outline-none focus:border-[#089981]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#F23645] mb-1">
                        Stop Loss
                      </label>
                      <input
                        type="number"
                        step={spec.minMove}
                        value={Number(item.points[2].price.toFixed(spec.decimals))}
                        onChange={(e) => updatePointPrice(2, e.target.value)}
                        className="w-full px-2 py-1.5 text-xs font-mono tabular-nums rounded bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#1E2634] text-slate-900 dark:text-[#E6ECF5] focus:outline-none focus:border-[#F23645]"
                      />
                    </div>
                  </div>

                  <div className="text-xs font-semibold text-slate-800 dark:text-[#E6ECF5] pt-1">
                    Position Size & Risk Calculator
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-[#8693A6] mb-1">
                        Account ($)
                      </label>
                      <input
                        type="number"
                        min={10}
                        step={100}
                        value={posCalc.accountBalance}
                        onChange={(e) =>
                          onUpdate(item.id, {
                            positionCalc: {
                              ...posCalc,
                              accountBalance: Math.max(0, Number(e.target.value) || 0),
                            },
                          })
                        }
                        className="w-full px-2 py-1.5 text-xs font-mono tabular-nums rounded bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#1E2634] text-slate-900 dark:text-[#E6ECF5]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-[#8693A6] mb-1">
                        Risk Mode
                      </label>
                      <div className="flex rounded border border-slate-200 dark:border-[#1E2634] bg-slate-100 dark:bg-[#0B0E14] p-0.5">
                        {(['percent', 'amount'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() =>
                              onUpdate(item.id, {
                                positionCalc: { ...posCalc, riskMode: m },
                              })
                            }
                            className={`flex-1 py-1 text-[11px] font-mono rounded-sm cursor-pointer ${
                              posCalc.riskMode === m
                                ? 'bg-[#2962FF] text-white'
                                : 'text-slate-600 dark:text-[#8693A6]'
                            }`}
                          >
                            {m === 'percent' ? '%' : '$'}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-[#8693A6] mb-1">
                        {posCalc.riskMode === 'percent' ? 'Risk (%)' : 'Risk ($)'}
                      </label>
                      <input
                        type="number"
                        min={0.1}
                        step={posCalc.riskMode === 'percent' ? 0.25 : 10}
                        value={
                          posCalc.riskMode === 'percent' ? posCalc.riskPercent : posCalc.riskAmount
                        }
                        onChange={(e) => {
                          const v = Math.max(0, Number(e.target.value) || 0);
                          onUpdate(item.id, {
                            positionCalc:
                              posCalc.riskMode === 'percent'
                                ? { ...posCalc, riskPercent: v }
                                : { ...posCalc, riskAmount: v },
                          });
                        }}
                        className="w-full px-2 py-1.5 text-xs font-mono tabular-nums rounded bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#1E2634] text-slate-900 dark:text-[#E6ECF5]"
                      />
                    </div>
                  </div>

                  {metrics && (
                    <div className="grid grid-cols-4 gap-2 p-2.5 rounded border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0B0E14] font-mono tabular-nums">
                      <div>
                        <div className="text-[10px] text-slate-500 dark:text-[#8693A6]">Lot Size</div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-[#E6ECF5]">
                          {metrics.lotSize !== null ? metrics.lotSize.toFixed(2) : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500 dark:text-[#8693A6]">R:R Ratio</div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-[#E6ECF5]">
                          {metrics.rrRatio !== null ? `1:${metrics.rrRatio.toFixed(2)}` : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[#F23645]">Risk</div>
                        <div className="text-xs font-semibold text-[#F23645]">
                          -${metrics.riskDollars.toFixed(0)} ({metrics.riskPips.toFixed(1)}p)
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-[#089981]">Reward</div>
                        <div className="text-xs font-semibold text-[#089981]">
                          +${metrics.rewardDollars !== null ? metrics.rewardDollars.toFixed(0) : '0'} (
                          {metrics.rewardPips.toFixed(1)}p)
                        </div>
                      </div>
                    </div>
                  )}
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
        <div className="flex items-center justify-end px-4 py-2.5 border-t border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0D1119]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded text-xs font-semibold bg-[#2962FF] text-white hover:bg-[#1E53E5] transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
