import {
  Activity,
  BarChart2,
  CandlestickChart,
  Grid3X3,
  ListTree,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_CHART_SETTINGS,
  resolveChartBackground,
  type ChartBackgroundMode,
  type ChartSettings,
  type ChartTimezone,
  type ChartType,
  type CrosshairLineStyle,
  type GridMode,
} from '../types/settings';

type SettingsTab = 'symbol' | 'status' | 'scales' | 'canvas' | 'trading';

interface ChartSettingsModalProps {
  open: boolean;
  theme?: 'dark' | 'light';
  settings: ChartSettings;
  onChange: (next: ChartSettings) => void;
  onClose: () => void;
}

const TABS: { id: SettingsTab; label: string; icon: typeof CandlestickChart }[] = [
  { id: 'symbol', label: 'Symbol', icon: CandlestickChart },
  { id: 'status', label: 'Status line', icon: ListTree },
  { id: 'scales', label: 'Scales & lines', icon: SlidersHorizontal },
  { id: 'canvas', label: 'Canvas', icon: Grid3X3 },
  { id: 'trading', label: 'Trading', icon: Activity },
];

function SettingToggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div
      onClick={() => onChange(!checked)}
      className="flex items-center justify-between gap-4 py-2 cursor-pointer group select-none"
    >
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-slate-800 dark:text-[#E6ECF5] group-hover:text-slate-950 dark:group-hover:text-white">
          {label}
        </div>
        {description && (
          <div className="text-[11px] text-slate-500 dark:text-[#8693A6] mt-0.5">
            {description}
          </div>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={(e) => {
          e.stopPropagation();
          onChange(!checked);
        }}
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF] ${
          checked ? 'bg-[#2962FF]' : 'bg-slate-300 dark:bg-[#2A3346]'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
            checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
          }`}
        />
      </button>
    </div>
  );
}

function ColorSwatchInput({
  label,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className={`flex items-center justify-between gap-2 ${disabled ? 'opacity-45 pointer-events-none' : ''}`}>
      <span className="text-xs text-slate-600 dark:text-[#9AA5B8]">{label}</span>
      <label className="inline-flex items-center gap-2 px-2 py-1 rounded border border-slate-200 dark:border-[#252E3F] bg-slate-50 dark:bg-[#0B0E14] cursor-pointer hover:border-slate-300 dark:hover:border-[#364156]">
        <span
          className="w-3.5 h-3.5 rounded-xs border border-black/15 dark:border-white/15 shrink-0"
          style={{ backgroundColor: value }}
        />
        <span className="text-[11px] font-mono tabular-nums text-slate-700 dark:text-[#CBD5E1] uppercase">
          {value}
        </span>
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="sr-only"
          disabled={disabled}
        />
      </label>
    </div>
  );
}

function MarginControlRow({
  label,
  value,
  min,
  max,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  onChange: (next: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-xs text-slate-600 dark:text-[#9AA5B8] w-20 shrink-0">{label}</span>
      <div className="flex items-center gap-2.5 flex-1 justify-end">
        <input
          type="range"
          min={min}
          max={max}
          step={1}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-28 sm:w-36 accent-[#2962FF] cursor-pointer"
        />
        <div className="inline-flex items-center rounded border border-slate-200 dark:border-[#252E3F] bg-slate-50 dark:bg-[#0B0E14] px-2 py-1 focus-within:border-[#2962FF]">
          <input
            type="number"
            min={min}
            max={max}
            step={1}
            value={value}
            onChange={(e) => {
              const raw = Number(e.target.value);
              if (Number.isFinite(raw)) {
                onChange(Math.max(min, Math.min(max, Math.round(raw))));
              }
            }}
            aria-label={label}
            className="w-9 bg-transparent text-right text-xs font-mono tabular-nums text-slate-800 dark:text-[#E6ECF5] focus:outline-none"
          />
          <span className="ml-1 text-[11px] text-slate-400 dark:text-[#64748B] select-none">
            {unit}
          </span>
        </div>
      </div>
    </div>
  );
}

export function ChartSettingsModal({
  open,
  theme = 'dark',
  settings,
  onChange,
  onClose,
}: ChartSettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('symbol');
  const snapshotRef = useRef<ChartSettings | null>(null);

  useEffect(() => {
    if (open) {
      snapshotRef.current = { ...settings };
    } else {
      snapshotRef.current = null;
    }
    // Capture snapshot only when modal opens/closes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleCancel = () => {
    if (snapshotRef.current) {
      onChange(snapshotRef.current);
    }
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (snapshotRef.current) {
          onChange(snapshotRef.current);
        }
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onChange, onClose]);

  if (!open) return null;

  const update = <K extends keyof ChartSettings>(key: K, value: ChartSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  const updateMany = (patch: Partial<ChartSettings>) => {
    onChange({ ...settings, ...patch });
  };

  const resolvedBg = resolveChartBackground(settings, theme);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55"
      onMouseDown={handleCancel}
      role="dialog"
      aria-modal="true"
      aria-labelledby="chart-settings-title"
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-[680px] h-[540px] max-h-[88vh] flex flex-col bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#242C3D] rounded-lg shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="h-12 shrink-0 flex items-center justify-between px-5 border-b border-slate-200 dark:border-[#222938]">
          <h2
            id="chart-settings-title"
            className="text-sm font-semibold text-slate-900 dark:text-[#E6ECF5]"
          >
            Chart settings
          </h2>
          <button
            type="button"
            onClick={handleCancel}
            aria-label="Close settings"
            className="p-1.5 rounded text-slate-500 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1D2433] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 flex flex-col sm:flex-row">
          {/* Category Sidebar */}
          <nav
            aria-label="Settings sections"
            className="sm:w-44 shrink-0 flex sm:flex-col gap-1 p-2.5 border-b sm:border-b-0 sm:border-r border-slate-200 dark:border-[#222938] bg-slate-50/70 dark:bg-[#0F131C] overflow-x-auto"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer text-left ${
                    active
                      ? 'bg-[#2962FF]/12 text-[#2962FF] dark:bg-[#2962FF]/20 dark:text-[#6694FF]'
                      : 'text-slate-600 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-[#E6ECF5] hover:bg-slate-200/50 dark:hover:bg-[#1A2130]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Content Panel */}
          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-5">
            {activeTab === 'symbol' && (
              <>
                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[13px] font-medium text-slate-800 dark:text-[#E6ECF5]">
                        Chart type
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#8693A6]">
                        Switch between Candlestick bars and closing-price Line
                      </div>
                    </div>
                    <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-100 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#242C3D]">
                      {(
                        [
                          { id: 'candles', label: 'Candles' },
                          { id: 'line', label: 'Line' },
                        ] as { id: ChartType; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => update('chartType', opt.id)}
                          className={`px-3 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                            settings.chartType === opt.id
                              ? 'bg-[#2962FF] text-white'
                              : 'text-slate-600 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>

                {settings.chartType === 'candles' ? (
                  <section className="pt-3 border-t border-slate-200 dark:border-[#222938] space-y-2.5">
                    <h3 className="text-xs font-semibold text-slate-500 dark:text-[#8693A6]">
                      Candles
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5">
                      <ColorSwatchInput
                        label="Bullish body"
                        value={settings.bullBodyColor}
                        onChange={(v) => update('bullBodyColor', v)}
                      />
                      <ColorSwatchInput
                        label="Bearish body"
                        value={settings.bearBodyColor}
                        onChange={(v) => update('bearBodyColor', v)}
                      />
                      <ColorSwatchInput
                        label="Bullish wick"
                        value={settings.bullWickColor}
                        onChange={(v) => update('bullWickColor', v)}
                      />
                      <ColorSwatchInput
                        label="Bearish wick"
                        value={settings.bearWickColor}
                        onChange={(v) => update('bearWickColor', v)}
                      />
                    </div>

                    <div className="pt-1 border-t border-slate-100 dark:border-[#1E2534]">
                      <SettingToggle
                        label="Candle borders"
                        description="Draw crisp 1px outlines around candle bodies"
                        checked={settings.showCandleBorders}
                        onChange={(v) => update('showCandleBorders', v)}
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 pt-1">
                        <ColorSwatchInput
                          label="Bullish border"
                          value={settings.bullBorderColor}
                          onChange={(v) => update('bullBorderColor', v)}
                          disabled={!settings.showCandleBorders}
                        />
                        <ColorSwatchInput
                          label="Bearish border"
                          value={settings.bearBorderColor}
                          onChange={(v) => update('bearBorderColor', v)}
                          disabled={!settings.showCandleBorders}
                        />
                      </div>
                    </div>
                  </section>
                ) : (
                  <section className="pt-3 border-t border-slate-200 dark:border-[#222938] space-y-3">
                    <h3 className="text-xs font-semibold text-slate-500 dark:text-[#8693A6]">
                      Line
                    </h3>
                    <ColorSwatchInput
                      label="Line color"
                      value={settings.lineChartColor}
                      onChange={(v) => update('lineChartColor', v)}
                    />
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-xs text-slate-600 dark:text-[#9AA5B8]">
                        Line thickness
                      </span>
                      <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-100 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#242C3D]">
                        {([1, 2, 3] as const).map((w) => (
                          <button
                            key={w}
                            type="button"
                            onClick={() => update('lineChartWidth', w)}
                            className={`px-3 py-1 rounded text-xs font-mono font-medium transition-colors cursor-pointer ${
                              settings.lineChartWidth === w
                                ? 'bg-[#2962FF] text-white'
                                : 'text-slate-600 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {w}px
                          </button>
                        ))}
                      </div>
                    </div>
                  </section>
                )}

                <section className="pt-3 border-t border-slate-200 dark:border-[#222938] space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-[#8693A6]">
                    <BarChart2 className="w-3.5 h-3.5" />
                    <span>Volume histogram</span>
                  </div>
                  <SettingToggle
                    label="Show volume bars"
                    description="Display tick volume overlay along the bottom of the plot"
                    checked={settings.showVolume}
                    onChange={(v) => update('showVolume', v)}
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5">
                    <ColorSwatchInput
                      label="Up volume"
                      value={settings.bullVolumeColor}
                      onChange={(v) => update('bullVolumeColor', v)}
                      disabled={!settings.showVolume}
                    />
                    <ColorSwatchInput
                      label="Down volume"
                      value={settings.bearVolumeColor}
                      onChange={(v) => update('bearVolumeColor', v)}
                      disabled={!settings.showVolume}
                    />
                  </div>
                </section>
              </>
            )}

            {activeTab === 'status' && (
              <section className="space-y-1 divide-y divide-slate-100 dark:divide-[#1E2534]">
                <SettingToggle
                  label="Symbol title & timeframe"
                  description="Show instrument pair, full name, timeframe, and OANDA source"
                  checked={settings.showLegendTitle}
                  onChange={(v) => update('showLegendTitle', v)}
                />
                <SettingToggle
                  label="OHLC values"
                  description="Show Open, High, Low, Close prices for the hovered or latest bar"
                  checked={settings.showLegendOhlcv}
                  onChange={(v) => update('showLegendOhlcv', v)}
                />
                <SettingToggle
                  label="Bar change values"
                  description="Show price delta and percentage change next to OHLC"
                  checked={settings.showLegendBarChange}
                  onChange={(v) => update('showLegendBarChange', v)}
                />
                <SettingToggle
                  label="Volume value"
                  description="Show tick volume count in the legend row"
                  checked={settings.showLegendVolume}
                  onChange={(v) => update('showLegendVolume', v)}
                />
                <SettingToggle
                  label="Bid / Ask / Spread readout"
                  description="Display live Bid, Ask, and pip spread in the top legend"
                  checked={settings.showLegendBidAsk}
                  onChange={(v) => update('showLegendBidAsk', v)}
                />
              </section>
            )}

            {activeTab === 'scales' && (
              <section className="space-y-4">
                <div className="space-y-1 divide-y divide-slate-100 dark:divide-[#1E2534]">
                  <SettingToggle
                    label="Last price line"
                    description="Horizontal dashed line extending across the chart from the latest close"
                    checked={settings.showLastPriceLine}
                    onChange={(v) => update('showLastPriceLine', v)}
                  />
                  <SettingToggle
                    label="Last price axis label"
                    description="Highlight the current close price badge on the right price scale"
                    checked={settings.showLastPriceLabel}
                    onChange={(v) => update('showLastPriceLabel', v)}
                  />
                  <SettingToggle
                    label="Countdown to bar close"
                    description="Show live remaining time until the current candle closes"
                    checked={settings.showCountdown}
                    onChange={(v) => update('showCountdown', v)}
                  />
                  <SettingToggle
                    label="High and low price lines"
                    description="Show subtle high and low markers for the visible candle range"
                    checked={settings.showHighLowLines}
                    onChange={(v) => update('showHighLowLines', v)}
                  />
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-[#222938] space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[13px] font-medium text-slate-800 dark:text-[#E6ECF5]">
                        Time axis timezone
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#8693A6]">
                        Applies to time labels, crosshair tag, and footer clock
                      </div>
                    </div>
                    <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-100 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#242C3D]">
                      {(['UTC', 'local'] as ChartTimezone[]).map((tz) => (
                        <button
                          key={tz}
                          type="button"
                          onClick={() => update('timezone', tz)}
                          className={`px-3 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                            settings.timezone === tz
                              ? 'bg-[#2962FF] text-white'
                              : 'text-slate-600 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {tz === 'UTC' ? 'UTC' : 'Local'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            )}

            {activeTab === 'canvas' && (
              <section className="space-y-4">
                {/* Background */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[13px] font-medium text-slate-800 dark:text-[#E6ECF5]">
                        Background
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#8693A6]">
                        Choose theme auto, solid color, or vertical gradient
                      </div>
                    </div>
                    <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-100 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#242C3D]">
                      {(
                        [
                          { id: 'auto', label: 'Auto' },
                          { id: 'solid', label: 'Solid' },
                          { id: 'gradient', label: 'Gradient' },
                        ] as { id: ChartBackgroundMode; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            if (opt.id === 'auto') {
                              update('backgroundMode', 'auto');
                            } else if (opt.id === 'solid') {
                              updateMany({
                                backgroundMode: 'solid',
                                backgroundColor:
                                  settings.backgroundMode === 'auto'
                                    ? resolvedBg.primaryColor
                                    : settings.backgroundColor,
                              });
                            } else {
                              updateMany({
                                backgroundMode: 'gradient',
                                backgroundColor:
                                  settings.backgroundMode === 'auto'
                                    ? theme === 'dark'
                                      ? '#0B0E14'
                                      : '#FFFFFF'
                                    : settings.backgroundColor,
                                backgroundColorBottom:
                                  settings.backgroundMode === 'auto'
                                    ? theme === 'dark'
                                      ? '#131A26'
                                      : '#E2E8F0'
                                    : settings.backgroundColorBottom,
                              });
                            }
                          }}
                          className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                            resolvedBg.mode === opt.id
                              ? 'bg-[#2962FF] text-white'
                              : 'text-slate-600 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {resolvedBg.mode === 'gradient' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5">
                      <ColorSwatchInput
                        label="Top color"
                        value={resolvedBg.primaryColor}
                        onChange={(v) => updateMany({ backgroundMode: 'gradient', backgroundColor: v })}
                      />
                      <ColorSwatchInput
                        label="Bottom color"
                        value={resolvedBg.bottomColor}
                        onChange={(v) =>
                          updateMany({ backgroundMode: 'gradient', backgroundColorBottom: v })
                        }
                      />
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <ColorSwatchInput
                        label="Background color"
                        value={resolvedBg.primaryColor}
                        onChange={(v) => updateMany({ backgroundMode: 'solid', backgroundColor: v })}
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-slate-600 dark:text-[#9AA5B8]">Presets</span>
                        <div className="flex items-center gap-1.5 flex-wrap justify-end">
                          {[
                            { color: '#0B0E14', title: 'Vantage Dark (#0B0E14)' },
                            { color: '#000000', title: 'Pure Black (#000000)' },
                            { color: '#131722', title: 'TradingView Dark (#131722)' },
                            { color: '#181C27', title: 'Midnight Slate (#181C27)' },
                            { color: '#0F172A', title: 'Deep Navy (#0F172A)' },
                            { color: '#F8FAFC', title: 'Soft Light (#F8FAFC)' },
                            { color: '#FFFFFF', title: 'Pure White (#FFFFFF)' },
                            { color: '#E2E8F0', title: 'Cool Gray (#E2E8F0)' },
                          ].map((preset) => {
                            const active =
                              resolvedBg.mode === 'solid' &&
                              resolvedBg.primaryColor.toUpperCase() === preset.color;
                            return (
                              <button
                                key={preset.color}
                                type="button"
                                title={preset.title}
                                aria-label={preset.title}
                                onClick={() =>
                                  updateMany({
                                    backgroundMode: 'solid',
                                    backgroundColor: preset.color,
                                  })
                                }
                                className={`w-5 h-5 rounded-xs border transition-transform cursor-pointer hover:scale-110 ${
                                  active
                                    ? 'ring-2 ring-[#2962FF] border-white dark:border-[#0B0E14]'
                                    : 'border-black/20 dark:border-white/20'
                                }`}
                                style={{ backgroundColor: preset.color }}
                              />
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-[#222938] flex items-center justify-between gap-4">
                  <div>
                    <div className="text-[13px] font-medium text-slate-800 dark:text-[#E6ECF5]">
                      Grid lines
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#8693A6]">
                      Show or hide vertical and horizontal background grid lines
                    </div>
                  </div>
                  <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-100 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#242C3D]">
                    {(
                      [
                        { id: 'none', label: 'None' },
                        { id: 'both', label: 'Both' },
                        { id: 'vertical', label: 'Vert' },
                        { id: 'horizontal', label: 'Horz' },
                      ] as { id: GridMode; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => update('gridMode', opt.id)}
                        className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                          settings.gridMode === opt.id
                            ? 'bg-[#2962FF] text-white'
                            : 'text-slate-600 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-[#222938] space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[13px] font-medium text-slate-800 dark:text-[#E6ECF5]">
                        Crosshair line style
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#8693A6]">
                        Choose dashed, solid, or dotted crosshair lines
                      </div>
                    </div>
                    <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-100 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#242C3D]">
                      {(
                        [
                          { id: 'dashed', label: 'Dashed' },
                          { id: 'solid', label: 'Solid' },
                          { id: 'dotted', label: 'Dotted' },
                        ] as { id: CrosshairLineStyle; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => update('crosshairStyle', opt.id)}
                          className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                            settings.crosshairStyle === opt.id
                              ? 'bg-[#2962FF] text-white'
                              : 'text-slate-600 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <ColorSwatchInput
                    label="Crosshair color"
                    value={settings.crosshairColor}
                    onChange={(v) => update('crosshairColor', v)}
                  />
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-[#222938] space-y-2.5">
                  <div>
                    <div className="text-[13px] font-medium text-slate-800 dark:text-[#E6ECF5]">
                      Margins
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#8693A6]">
                      Adjust chart edge spacing around candles (Top, Bottom, and Right)
                    </div>
                  </div>
                  <div className="space-y-2 pt-0.5">
                    <MarginControlRow
                      label="Top"
                      value={settings.topMarginPercent}
                      min={0}
                      max={40}
                      unit="%"
                      onChange={(v) => update('topMarginPercent', v)}
                    />
                    <MarginControlRow
                      label="Bottom"
                      value={settings.bottomMarginPercent}
                      min={0}
                      max={40}
                      unit="%"
                      onChange={(v) => update('bottomMarginPercent', v)}
                    />
                    <MarginControlRow
                      label="Right"
                      value={settings.rightMarginBars}
                      min={0}
                      max={50}
                      unit="bars"
                      onChange={(v) => update('rightMarginBars', v)}
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-[#222938]">
                  <SettingToggle
                    label="Chart watermark"
                    description="Display subtle symbol and timeframe label behind candlesticks"
                    checked={settings.showWatermark}
                    onChange={(v) => update('showWatermark', v)}
                  />
                </div>
              </section>
            )}

            {activeTab === 'trading' && (
              <section className="space-y-4">
                <div className="space-y-2.5">
                  <SettingToggle
                    label="Bid and Ask price lines"
                    description="Plot live OANDA Bid and Ask lines and axis badges"
                    checked={settings.showBidAsk}
                    onChange={(v) => update('showBidAsk', v)}
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5">
                    <ColorSwatchInput
                      label="Bid line color"
                      value={settings.bidLineColor}
                      onChange={(v) => update('bidLineColor', v)}
                      disabled={!settings.showBidAsk}
                    />
                    <ColorSwatchInput
                      label="Ask line color"
                      value={settings.askLineColor}
                      onChange={(v) => update('askLineColor', v)}
                      disabled={!settings.showBidAsk}
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-[#222938]">
                  <SettingToggle
                    label="Weak OHLC magnet snap"
                    description="Snap crosshair and drawing points to nearby Open, High, Low, or Close"
                    checked={settings.magnetEnabled}
                    onChange={(v) => update('magnetEnabled', v)}
                  />
                </div>
              </section>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="h-14 shrink-0 flex items-center justify-between px-5 border-t border-slate-200 dark:border-[#222938] bg-slate-50/70 dark:bg-[#0F131C]">
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_CHART_SETTINGS })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium text-slate-600 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-[#1D2433] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Defaults</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCancel}
              className="px-4 py-1.5 rounded text-xs font-medium text-slate-700 dark:text-[#CBD5E1] border border-slate-200 dark:border-[#2A3346] hover:bg-slate-100 dark:hover:bg-[#1D2433] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-1.5 rounded text-xs font-semibold bg-[#2962FF] text-white hover:bg-[#1E53E5] transition-colors cursor-pointer"
            >
              OK
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
