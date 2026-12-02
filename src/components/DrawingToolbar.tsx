import {
  ArrowUpRight,
  Brush,
  ChevronRight,
  Crosshair,
  Eye,
  EyeOff,
  Heart,
  Lock,
  Minus,
  PenTool,
  Ruler,
  SlidersHorizontal,
  Square,
  Trash2,
  TrendingUp,
  Type,
  Unlock,
  ZoomIn,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { DrawingToolType } from '../types/drawings';

interface DrawingToolbarProps {
  activeTool: DrawingToolType;
  onSelectTool: (tool: DrawingToolType) => void;
  magnetEnabled: boolean;
  onToggleMagnet: () => void;
  stayInDrawingMode: boolean;
  onToggleStayInDrawingMode: () => void;
  drawingsLocked: boolean;
  onToggleDrawingsLocked: () => void;
  drawingsHidden: boolean;
  onToggleDrawingsHidden: () => void;
  favoritesBarVisible: boolean;
  onToggleFavoritesBar: () => void;
  onZoomReset: () => void;
  onRemoveSelectedOrAll: () => void;
  hasSelection: boolean;
  drawingCount: number;
}

type GroupMenu = 'lines' | 'positions' | null;

const LINE_TOOLS: { id: DrawingToolType; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'trendline', label: 'Trend Line', icon: TrendingUp },
  { id: 'arrow', label: 'Arrow', icon: ArrowUpRight },
  { id: 'ray', label: 'Ray', icon: ArrowUpRight },
  { id: 'horizontal', label: 'Horizontal Line', icon: Minus },
];

const POSITION_TOOLS: { id: DrawingToolType; label: string }[] = [
  { id: 'long', label: 'Long Position' },
  { id: 'short', label: 'Short Position' },
];

export function DrawingToolbar({
  activeTool,
  onSelectTool,
  magnetEnabled,
  onToggleMagnet,
  stayInDrawingMode,
  onToggleStayInDrawingMode,
  drawingsLocked,
  onToggleDrawingsLocked,
  drawingsHidden,
  onToggleDrawingsHidden,
  favoritesBarVisible,
  onToggleFavoritesBar,
  onZoomReset,
  onRemoveSelectedOrAll,
  hasSelection,
  drawingCount,
}: DrawingToolbarProps) {
  const [openMenu, setOpenMenu] = useState<GroupMenu>(null);
  const [lastLineTool, setLastLineTool] = useState<DrawingToolType>('arrow');
  const [lastPosTool, setLastPosTool] = useState<DrawingToolType>('long');
  const railRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (LINE_TOOLS.some((t) => t.id === activeTool)) {
      setLastLineTool(activeTool);
    } else if (activeTool === 'long' || activeTool === 'short') {
      setLastPosTool(activeTool);
    }
  }, [activeTool]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (railRef.current && !railRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, []);

  const isLineActive = LINE_TOOLS.some((t) => t.id === activeTool);
  const isPosActive = activeTool === 'long' || activeTool === 'short';

  const btnBase =
    'relative w-8 h-8 rounded flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF]';
  const btnInactive =
    'text-slate-500 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-[#E6ECF5] hover:bg-slate-100 dark:hover:bg-[#1A2232]';
  const btnActive =
    'bg-[#2962FF]/15 text-[#2962FF] dark:bg-[#2962FF]/20 dark:text-[#6694FF]';

  return (
    <aside
      ref={railRef}
      aria-label="Drawing tools"
      className="w-11 shrink-0 flex flex-col items-center justify-between py-2 bg-white dark:bg-[#0B0E14] border-r border-slate-200 dark:border-[#1E2634] select-none z-30"
    >
      <div className="flex flex-col items-center gap-1 w-full">
        {/* 1. Crosshair / Cursor */}
        <button
          type="button"
          onClick={() => {
            onSelectTool('cursor');
            setOpenMenu(null);
          }}
          title="Crosshair / Select (Esc)"
          aria-label="Crosshair"
          className={`${btnBase} ${activeTool === 'cursor' ? btnActive : btnInactive}`}
        >
          <Crosshair className="w-[18px] h-[18px]" strokeWidth={1.6} />
        </button>

        {/* 2. Trendline / Arrow / Ray / Horizontal */}
        <div className="relative flex items-center justify-center">
          <button
            type="button"
            onClick={() => {
              onSelectTool(lastLineTool);
              setOpenMenu(null);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              setOpenMenu((m) => (m === 'lines' ? null : 'lines'));
            }}
            title="Trend Line / Arrow / Horizontal"
            aria-label="Line drawing tools"
            className={`${btnBase} ${isLineActive ? btnActive : btnInactive}`}
          >
            {lastLineTool === 'arrow' ? (
              <ArrowUpRight className="w-[18px] h-[18px]" strokeWidth={1.6} />
            ) : lastLineTool === 'horizontal' ? (
              <Minus className="w-[18px] h-[18px]" strokeWidth={1.6} />
            ) : (
              <TrendingUp className="w-[18px] h-[18px]" strokeWidth={1.6} />
            )}
            <span
              role="button"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                setOpenMenu((m) => (m === 'lines' ? null : 'lines'));
              }}
              aria-label="More line tools"
              className="absolute right-0 bottom-0 p-0.5 text-slate-400 hover:text-slate-900 dark:hover:text-white"
            >
              <ChevronRight className="w-2.5 h-2.5 rotate-45" />
            </span>
          </button>

          {openMenu === 'lines' && (
            <div className="absolute left-11 top-0 z-40 w-44 py-1 bg-white dark:bg-[#111620] border border-slate-200 dark:border-[#1E2634] rounded-md shadow-xl">
              {LINE_TOOLS.map((t) => {
                const Icon = t.icon;
                const active = activeTool === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      onSelectTool(t.id);
                      setOpenMenu(null);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-left cursor-pointer ${
                      active
                        ? 'bg-[#2962FF]/15 text-[#2962FF] dark:text-[#6694FF] font-medium'
                        : 'text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-100 dark:hover:bg-[#1A2232]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 3. Fibonacci Retracement */}
        <button
          type="button"
          onClick={() => {
            onSelectTool('fib');
            setOpenMenu(null);
          }}
          title="Fib Retracement"
          aria-label="Fib Retracement"
          className={`${btnBase} ${activeTool === 'fib' ? btnActive : btnInactive}`}
        >
          <SlidersHorizontal className="w-[18px] h-[18px]" strokeWidth={1.6} />
        </button>

        {/* 4. Rectangle / Supply & Demand Zone */}
        <button
          type="button"
          onClick={() => {
            onSelectTool('rectangle');
            setOpenMenu(null);
          }}
          title="Rectangle / Zone"
          aria-label="Rectangle"
          className={`${btnBase} ${activeTool === 'rectangle' ? btnActive : btnInactive}`}
        >
          <Square className="w-[17px] h-[17px]" strokeWidth={1.6} />
        </button>

        {/* 5. Long / Short Position (R:R) */}
        <div className="relative flex items-center justify-center">
          <button
            type="button"
            onClick={() => {
              onSelectTool(lastPosTool);
              setOpenMenu(null);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              setOpenMenu((m) => (m === 'positions' ? null : 'positions'));
            }}
            title="Long / Short Position"
            aria-label="Long or Short position tool"
            className={`${btnBase} ${isPosActive ? btnActive : btnInactive}`}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="4" y1="6" x2="20" y2="6" />
              <line x1="4" y1="12" x2="20" y2="12" />
              <line x1="4" y1="18" x2="20" y2="18" />
              <circle cx="8" cy="6" r="1.5" fill="currentColor" />
              <circle cx="16" cy="18" r="1.5" fill="currentColor" />
            </svg>
            <span
              role="button"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                setOpenMenu((m) => (m === 'positions' ? null : 'positions'));
              }}
              aria-label="More position tools"
              className="absolute right-0 bottom-0 p-0.5 text-slate-400 hover:text-slate-900 dark:hover:text-white"
            >
              <ChevronRight className="w-2.5 h-2.5 rotate-45" />
            </span>
          </button>

          {openMenu === 'positions' && (
            <div className="absolute left-11 top-0 z-40 w-40 py-1 bg-white dark:bg-[#111620] border border-slate-200 dark:border-[#1E2634] rounded-md shadow-xl">
              {POSITION_TOOLS.map((t) => {
                const active = activeTool === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      onSelectTool(t.id);
                      setOpenMenu(null);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-left cursor-pointer ${
                      active
                        ? 'bg-[#2962FF]/15 text-[#2962FF] dark:text-[#6694FF] font-medium'
                        : 'text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-100 dark:hover:bg-[#1A2232]'
                    }`}
                  >
                    <span className="font-mono font-bold text-[11px]">
                      {t.id === 'long' ? 'L' : 'S'}
                    </span>
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 6. Brush / Freehand */}
        <button
          type="button"
          onClick={() => {
            onSelectTool('brush');
            setOpenMenu(null);
          }}
          title="Brush"
          aria-label="Brush"
          className={`${btnBase} ${activeTool === 'brush' ? btnActive : btnInactive}`}
        >
          <Brush className="w-[17px] h-[17px]" strokeWidth={1.6} />
        </button>

        {/* 7. Text Note */}
        <button
          type="button"
          onClick={() => {
            onSelectTool('text');
            setOpenMenu(null);
          }}
          title="Text Annotation"
          aria-label="Text"
          className={`${btnBase} ${activeTool === 'text' ? btnActive : btnInactive}`}
        >
          <Type className="w-[18px] h-[18px]" strokeWidth={1.6} />
        </button>

        {/* 8. Toggle Favorites Quick Bar */}
        <button
          type="button"
          onClick={onToggleFavoritesBar}
          title={favoritesBarVisible ? 'Hide Favorites Toolbar' : 'Show Favorites Toolbar'}
          aria-label="Toggle favorites toolbar"
          aria-pressed={favoritesBarVisible}
          className={`${btnBase} ${favoritesBarVisible ? btnActive : btnInactive}`}
        >
          <Heart className="w-[17px] h-[17px]" strokeWidth={1.6} />
        </button>

        <div className="w-5 h-px bg-slate-200 dark:bg-[#1E2634] my-1" />

        {/* 9. Measure / Ruler */}
        <button
          type="button"
          onClick={() => {
            onSelectTool('measure');
            setOpenMenu(null);
          }}
          title="Measure (Pips / Bars / %)"
          aria-label="Measure"
          className={`${btnBase} ${activeTool === 'measure' ? btnActive : btnInactive}`}
        >
          <Ruler className="w-[18px] h-[18px]" strokeWidth={1.6} />
        </button>

        {/* 10. Reset Zoom */}
        <button
          type="button"
          onClick={onZoomReset}
          title="Reset Chart Zoom (R)"
          aria-label="Reset zoom"
          className={`${btnBase} ${btnInactive}`}
        >
          <ZoomIn className="w-[18px] h-[18px]" strokeWidth={1.6} />
        </button>

        <div className="w-5 h-px bg-slate-200 dark:bg-[#1E2634] my-1" />

        {/* 11. Magnet Mode */}
        <button
          type="button"
          onClick={onToggleMagnet}
          title={magnetEnabled ? 'Weak Magnet On (Snap to OHLC)' : 'Magnet Off'}
          aria-label="Magnet mode"
          aria-pressed={magnetEnabled}
          className={`${btnBase} ${magnetEnabled ? btnActive : btnInactive}`}
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M6 15v-5a6 6 0 0 1 12 0v5" />
            <path d="M6 15h3v4H6z" />
            <path d="M15 15h3v4h-3z" />
          </svg>
        </button>

        {/* 12. Stay in Drawing Mode */}
        <button
          type="button"
          onClick={onToggleStayInDrawingMode}
          title={stayInDrawingMode ? 'Stay in Drawing Mode: On' : 'Stay in Drawing Mode: Off'}
          aria-label="Stay in drawing mode"
          aria-pressed={stayInDrawingMode}
          className={`${btnBase} ${stayInDrawingMode ? btnActive : btnInactive}`}
        >
          <PenTool className="w-[17px] h-[17px]" strokeWidth={1.6} />
        </button>

        {/* 13. Lock All Drawings */}
        <button
          type="button"
          onClick={onToggleDrawingsLocked}
          title={drawingsLocked ? 'Unlock Drawings' : 'Lock All Drawings'}
          aria-label="Lock all drawings"
          aria-pressed={drawingsLocked}
          className={`${btnBase} ${drawingsLocked ? btnActive : btnInactive}`}
        >
          {drawingsLocked ? (
            <Lock className="w-[17px] h-[17px]" strokeWidth={1.6} />
          ) : (
            <Unlock className="w-[17px] h-[17px]" strokeWidth={1.6} />
          )}
        </button>

        {/* 14. Hide All Drawings */}
        <button
          type="button"
          onClick={onToggleDrawingsHidden}
          title={drawingsHidden ? 'Show Drawings' : 'Hide All Drawings'}
          aria-label="Hide all drawings"
          aria-pressed={drawingsHidden}
          className={`${btnBase} ${drawingsHidden ? btnActive : btnInactive}`}
        >
          {drawingsHidden ? (
            <EyeOff className="w-[17px] h-[17px]" strokeWidth={1.6} />
          ) : (
            <Eye className="w-[17px] h-[17px]" strokeWidth={1.6} />
          )}
        </button>
      </div>

      {/* 15. Bottom Trash */}
      <div className="flex flex-col items-center gap-1 pt-2 border-t border-slate-200 dark:border-[#1E2634] w-full">
        <button
          type="button"
          onClick={onRemoveSelectedOrAll}
          disabled={drawingCount === 0}
          title={
            hasSelection
              ? 'Delete Selected Drawing (Del)'
              : `Clear All Drawings (${drawingCount})`
          }
          aria-label={hasSelection ? 'Delete selected drawing' : 'Clear all drawings'}
          className={`${btnBase} ${
            drawingCount > 0
              ? 'text-slate-500 dark:text-[#8693A6] hover:text-[#F23645] hover:bg-[#F23645]/10'
              : 'text-slate-300 dark:text-slate-700 cursor-not-allowed'
          }`}
        >
          <Trash2 className="w-[17px] h-[17px]" strokeWidth={1.6} />
        </button>
      </div>
    </aside>
  );
}
