import {
  ArrowUpRight,
  Brush,
  Eraser,
  GripVertical,
  MessageSquare,
  Plus,
  Ruler,
  SlidersHorizontal,
  Spline,
  Square,
  Star,
  Trash2,
  TrendingUp,
  Type,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { FAVORITABLE_TOOLS, type DrawingToolType } from '../types/drawings';

interface FavoritesToolbarProps {
  visible: boolean;
  activeTool: DrawingToolType;
  favoriteTools: DrawingToolType[];
  onToggleFavoriteTool: (tool: DrawingToolType) => void;
  onSelectTool: (tool: DrawingToolType) => void;
  color: string;
  onChangeColor: (color: string) => void;
  lineWidth: number;
  onChangeLineWidth: (width: number) => void;
  hasSelection: boolean;
  onDeleteSelected: () => void;
}

const SWATCH_COLORS = ['#E6ECF5', '#2962FF', '#089981', '#F23645', '#F59E0B', '#A855F7'];

function renderToolIcon(tool: DrawingToolType) {
  switch (tool) {
    case 'long':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="18" x2="21" y2="18" />
          <text x="9" y="10.5" fill="currentColor" stroke="none" fontSize="6.5" fontWeight="700" fontFamily="monospace">
            L
          </text>
        </svg>
      );
    case 'short':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="18" x2="21" y2="18" />
          <text x="9" y="16.5" fill="currentColor" stroke="none" fontSize="6.5" fontWeight="700" fontFamily="monospace">
            S
          </text>
        </svg>
      );
    case 'eraser':
      return <Eraser className="w-3.5 h-3.5" />;
    case 'trendline':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <line x1="6.5" y1="17.5" x2="17.5" y2="6.5" />
          <circle cx="5" cy="19" r="2" />
          <circle cx="19" cy="5" r="2" />
        </svg>
      );
    case 'arrow':
      return <ArrowUpRight className="w-3.5 h-3.5" />;
    case 'ray':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <line x1="6.5" y1="17.5" x2="10.5" y2="13.5" />
          <line x1="13.5" y1="10.5" x2="20" y2="4" />
          <circle cx="5" cy="19" r="2" />
          <circle cx="12" cy="12" r="2" />
        </svg>
      );
    case 'info_line':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <line x1="6.5" y1="17.5" x2="17.5" y2="6.5" />
          <circle cx="5" cy="19" r="2" />
          <circle cx="19" cy="5" r="2" />
          <rect x="12" y="14" width="8" height="5.5" rx="1.5" />
        </svg>
      );
    case 'extended':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <line x1="3.5" y1="20.5" x2="7.5" y2="16.5" />
          <line x1="10.5" y1="13.5" x2="13.5" y2="10.5" />
          <line x1="16.5" y1="7.5" x2="20.5" y2="3.5" />
          <circle cx="9" cy="15" r="2" />
          <circle cx="15" cy="9" r="2" />
        </svg>
      );
    case 'trend_angle':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <line x1="6.5" y1="17.5" x2="17.5" y2="6.5" />
          <line x1="7" y1="19" x2="20.5" y2="19" />
          <path d="M 11.5 19 A 6.5 6.5 0 0 0 9.6 14.4" />
          <circle cx="5" cy="19" r="2" />
          <circle cx="19" cy="5" r="2" />
        </svg>
      );
    case 'horizontal':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <line x1="3" y1="12" x2="10" y2="12" />
          <line x1="14" y1="12" x2="21" y2="12" />
          <circle cx="12" cy="12" r="2" />
        </svg>
      );
    case 'horizontal_ray':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <line x1="7" y1="12" x2="21" y2="12" />
          <circle cx="5" cy="12" r="2" />
        </svg>
      );
    case 'vertical':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <line x1="12" y1="3" x2="12" y2="10" />
          <line x1="12" y1="14" x2="12" y2="21" />
          <circle cx="12" cy="12" r="2" />
        </svg>
      );
    case 'crossline':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <line x1="3" y1="12" x2="10" y2="12" />
          <line x1="14" y1="12" x2="21" y2="12" />
          <line x1="12" y1="3" x2="12" y2="10" />
          <line x1="12" y1="14" x2="12" y2="21" />
          <circle cx="12" cy="12" r="2" />
        </svg>
      );
    case 'rectangle':
      return <Square className="w-3.5 h-3.5" />;
    case 'fib':
      return <SlidersHorizontal className="w-3.5 h-3.5" />;
    case 'path':
      return <Spline className="w-3.5 h-3.5" />;
    case 'brush':
      return <Brush className="w-3.5 h-3.5" />;
    case 'text':
      return <Type className="w-3.5 h-3.5" />;
    case 'callout':
      return <MessageSquare className="w-3.5 h-3.5" />;
    case 'measure':
      return <Ruler className="w-3.5 h-3.5" />;
    default:
      return <TrendingUp className="w-3.5 h-3.5" />;
  }
}

export function FavoritesToolbar({
  visible,
  activeTool,
  favoriteTools,
  onToggleFavoriteTool,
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
  const [showCustomize, setShowCustomize] = useState(false);
  const barRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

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
    const onOutside = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setShowPalette(false);
        setShowCustomize(false);
      }
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousedown', onOutside);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousedown', onOutside);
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
      ref={barRef}
      style={{ left: pos.x, top: pos.y }}
      className="absolute z-20 flex items-center gap-0.5 px-1.5 py-1 rounded-md bg-white dark:bg-[#161B26] border border-slate-200 dark:border-[#262E3D] shadow-lg select-none"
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

      {/* Dynamic Starred Tools */}
      {favoriteTools.map((toolId) => {
        const meta = FAVORITABLE_TOOLS.find((t) => t.id === toolId);
        if (!meta) return null;
        return (
          <button
            key={toolId}
            type="button"
            onClick={() => onSelectTool(toolId)}
            title={meta.label}
            aria-label={meta.label}
            className={btnCls(activeTool === toolId)}
          >
            {renderToolIcon(toolId)}
          </button>
        );
      })}

      {/* Customize Starred Tools Popover */}
      <div className="relative">
        <button
          type="button"
          onClick={() => {
            setShowCustomize((v) => !v);
            setShowPalette(false);
          }}
          title="Customize Favorite Tools"
          aria-label="Customize favorite tools"
          className={btnCls(showCustomize)}
        >
          <Plus className="w-3.5 h-3.5" />
        </button>

        {showCustomize && (
          <div className="absolute left-0 top-9 z-40 w-48 max-h-64 overflow-y-auto py-1 rounded-md bg-white dark:bg-[#161B26] border border-slate-200 dark:border-[#262E3D] shadow-xl">
            <div className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-500 dark:text-[#8693A6] border-b border-slate-200 dark:border-[#262E3D]">
              Star Favorite Tools
            </div>
            {FAVORITABLE_TOOLS.map((t) => {
              const isFav = favoriteTools.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onToggleFavoriteTool(t.id)}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-100 dark:hover:bg-[#1E2634] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    {renderToolIcon(t.id)}
                    <span>{t.label}</span>
                  </span>
                  <Star
                    className={`w-3 h-3 ${
                      isFav ? 'text-amber-400 fill-amber-400' : 'text-slate-300 dark:text-slate-600'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="w-px h-4 bg-slate-200 dark:bg-[#262E3D] mx-1" />

      {/* Color & Width Popover Trigger */}
      <div className="relative">
        <button
          type="button"
          onClick={() => {
            setShowPalette((v) => !v);
            setShowCustomize(false);
          }}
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
                {[1, 2, 3, 4].map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => onChangeLineWidth(w)}
                    className={`px-1.5 py-0.5 rounded text-[11px] font-mono cursor-pointer ${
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
