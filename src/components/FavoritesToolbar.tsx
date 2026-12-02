import {
  ArrowUpRight,
  Eraser,
  GripVertical,
  SlidersHorizontal,
  Square,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { DrawingToolType } from '../types/drawings';

interface FavoritesToolbarProps {
  visible: boolean;
  activeTool: DrawingToolType;
  onSelectTool: (tool: DrawingToolType) => void;
  color: string;
  onChangeColor: (color: string) => void;
  lineWidth: number;
  onChangeLineWidth: (width: number) => void;
  hasSelection: boolean;
  onDeleteSelected: () => void;
}

const SWATCH_COLORS = [
  '#E6ECF5',
  '#2962FF',
  '#089981',
  '#F23645',
  '#F59E0B',
  '#A855F7',
];

export function FavoritesToolbar({
  visible,
  activeTool,
  onSelectTool,
  color,
  onChangeColor,
  lineWidth,
  onChangeLineWidth,
  hasSelection,
  onDeleteSelected,
}: FavoritesToolbarProps) {
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 14, y: 58 });
  const [showPalette, setShowPalette] = useState(false);
  const draggingRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!draggingRef.current) return;
      const dx = e.clientX - draggingRef.current.startX;
      const dy = e.clientY - draggingRef.current.startY;
      setPos({
        x: Math.max(8, draggingRef.current.origX + dx),
        y: Math.max(8, draggingRef.current.origY + dy),
      });
    };
    const onMouseUp = () => {
      draggingRef.current = null;
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  if (!visible) return null;

  const btnCls = (active: boolean) =>
    `w-7 h-7 rounded flex items-center justify-center transition-colors cursor-pointer ${
      active
        ? 'bg-[#2962FF]/20 text-[#2962FF] dark:text-[#6694FF]'
        : 'text-slate-600 dark:text-[#CBD5E1] hover:bg-slate-100 dark:hover:bg-[#1E2634]'
    }`;

  return (
    <div
      style={{ left: pos.x, top: pos.y }}
      className="absolute z-20 flex items-center gap-0.5 px-1.5 py-1 rounded-md bg-white/95 dark:bg-[#161B26]/95 backdrop-blur-sm border border-slate-200 dark:border-[#262E3D] shadow-lg select-none"
    >
      {/* Drag Grip */}
      <button
        type="button"
        onMouseDown={(e) => {
          e.preventDefault();
          draggingRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origX: pos.x,
            origY: pos.y,
          };
        }}
        title="Drag toolbar"
        aria-label="Drag favorites toolbar"
        className="w-5 h-7 flex items-center justify-center text-slate-400 dark:text-[#64748B] hover:text-slate-600 dark:hover:text-[#CBD5E1] cursor-grab active:cursor-grabbing"
      >
        <GripVertical className="w-3.5 h-3.5" />
      </button>

      {/* Long Position */}
      <button
        type="button"
        onClick={() => onSelectTool('long')}
        title="Long Position (R:R)"
        aria-label="Long Position"
        className={btnCls(activeTool === 'long')}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="18" x2="21" y2="18" />
          <text x="9" y="10.5" fill="currentColor" stroke="none" fontSize="6.5" fontWeight="700" fontFamily="monospace">
            L
          </text>
        </svg>
      </button>

      {/* Short Position */}
      <button
        type="button"
        onClick={() => onSelectTool('short')}
        title="Short Position (R:R)"
        aria-label="Short Position"
        className={btnCls(activeTool === 'short')}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="18" x2="21" y2="18" />
          <text x="9" y="16.5" fill="currentColor" stroke="none" fontSize="6.5" fontWeight="700" fontFamily="monospace">
            S
          </text>
        </svg>
      </button>

      {/* Eraser */}
      <button
        type="button"
        onClick={() => onSelectTool('eraser')}
        title="Eraser"
        aria-label="Eraser"
        className={btnCls(activeTool === 'eraser')}
      >
        <Eraser className="w-4 h-4" strokeWidth={1.6} />
      </button>

      {/* Trend Line */}
      <button
        type="button"
        onClick={() => onSelectTool('trendline')}
        title="Trend Line"
        aria-label="Trend Line"
        className={btnCls(activeTool === 'trendline')}
      >
        <TrendingUp className="w-4 h-4" strokeWidth={1.6} />
      </button>

      {/* Arrow */}
      <button
        type="button"
        onClick={() => onSelectTool('arrow')}
        title="Arrow"
        aria-label="Arrow"
        className={btnCls(activeTool === 'arrow')}
      >
        <ArrowUpRight className="w-4 h-4" strokeWidth={1.6} />
      </button>

      {/* Rectangle */}
      <button
        type="button"
        onClick={() => onSelectTool('rectangle')}
        title="Rectangle"
        aria-label="Rectangle"
        className={btnCls(activeTool === 'rectangle')}
      >
        <Square className="w-3.5 h-3.5" strokeWidth={1.6} />
      </button>

      {/* Fib Retracement */}
      <button
        type="button"
        onClick={() => onSelectTool('fib')}
        title="Fib Retracement"
        aria-label="Fib Retracement"
        className={btnCls(activeTool === 'fib')}
      >
        <SlidersHorizontal className="w-4 h-4" strokeWidth={1.6} />
      </button>

      <div className="w-px h-4 bg-slate-200 dark:bg-[#262E3D] mx-1" />

      {/* Color & Width Popover Trigger */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setShowPalette((v) => !v)}
          title="Line Color & Width"
          aria-label="Line color and width"
          className="w-7 h-7 rounded flex items-center justify-center hover:bg-slate-100 dark:hover:bg-[#1E2634] cursor-pointer"
        >
          <span
            className="w-3.5 h-3.5 rounded-full border border-slate-300 dark:border-slate-600"
            style={{ backgroundColor: color }}
          />
        </button>

        {showPalette && (
          <div className="absolute left-0 top-9 z-40 p-2.5 rounded-md bg-white dark:bg-[#161B26] border border-slate-200 dark:border-[#262E3D] shadow-xl space-y-2.5 w-44">
            <div className="flex items-center justify-between gap-1">
              {SWATCH_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onChangeColor(c)}
                  style={{ backgroundColor: c }}
                  aria-label={`Color ${c}`}
                  className={`w-5 h-5 rounded-full border cursor-pointer transition-transform ${
                    color === c
                      ? 'border-[#2962FF] scale-110 ring-2 ring-[#2962FF]/40'
                      : 'border-slate-300 dark:border-slate-600'
                  }`}
                />
              ))}
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-slate-200 dark:border-[#262E3D]">
              <span className="text-[11px] font-mono text-slate-500 dark:text-[#8693A6]">
                Stroke
              </span>
              <div className="flex items-center gap-1">
                {[1, 2, 3].map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => onChangeLineWidth(w)}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono cursor-pointer ${
                      lineWidth === w
                        ? 'bg-[#2962FF] text-white'
                        : 'text-slate-600 dark:text-[#CBD5E1] hover:bg-slate-100 dark:hover:bg-[#1E2634]'
                    }`}
                  >
                    {w}px
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Quick Delete Selected */}
      {hasSelection && (
        <button
          type="button"
          onClick={onDeleteSelected}
          title="Delete selected drawing (Del)"
          aria-label="Delete selected drawing"
          className="w-7 h-7 rounded flex items-center justify-center text-[#F23645] hover:bg-[#F23645]/12 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
