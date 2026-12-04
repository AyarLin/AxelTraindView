import {
  Brush,
  Eraser,
  MessageSquare,
  Ruler,
  Spline,
  TrendingUp,
  Type,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { FAVORITABLE_TOOLS, type DrawingToolType } from '../types/drawings';

const FAVORITES_POS_KEY = 'vantagefx:favorites-toolbar-pos:v1';

interface FavoritesToolbarProps {
  visible: boolean;
  activeTool: DrawingToolType;
  favoriteTools: DrawingToolType[];
  onSelectTool: (tool: DrawingToolType) => void;
}

function loadSavedPosition(): { x: number; y: number } {
  try {
    const raw = window.localStorage.getItem(FAVORITES_POS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { x?: number; y?: number };
      if (
        typeof parsed.x === 'number' &&
        Number.isFinite(parsed.x) &&
        typeof parsed.y === 'number' &&
        Number.isFinite(parsed.y)
      ) {
        return { x: Math.max(8, parsed.x), y: Math.max(8, parsed.y) };
      }
    }
  } catch {
    // Ignore storage error
  }
  return { x: 14, y: 58 };
}

function renderToolIcon(tool: DrawingToolType) {
  switch (tool) {
    case 'arrow':
      return (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <line x1="6.4" y1="17.6" x2="17.6" y2="6.4" />
          <polygon points="15.8,8.2 10.6,9.5 14.5,13.4" fill="currentColor" stroke="none" />
          <circle cx="5" cy="19" r="2" />
          <circle cx="19" cy="5" r="2" />
        </svg>
      );
    case 'rectangle':
      return (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <line x1="7" y1="5" x2="17" y2="5" />
          <line x1="19" y1="7" x2="19" y2="17" />
          <line x1="17" y1="19" x2="7" y2="19" />
          <line x1="5" y1="17" x2="5" y2="7" />
          <circle cx="5" cy="5" r="2" />
          <circle cx="19" cy="5" r="2" />
          <circle cx="19" cy="19" r="2" />
          <circle cx="5" cy="19" r="2" />
        </svg>
      );
    case 'fib':
      return (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <line x1="4" y1="6" x2="20" y2="6" />
          <line x1="4" y1="10" x2="16" y2="10" />
          <line x1="4" y1="14" x2="20" y2="14" />
          <line x1="8" y1="18" x2="20" y2="18" />
          <circle cx="18" cy="10" r="2" />
          <circle cx="6" cy="18" r="2" />
        </svg>
      );
    case 'trendline':
      return (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <line x1="6.5" y1="17.5" x2="17.5" y2="6.5" />
          <circle cx="5" cy="19" r="2" />
          <circle cx="19" cy="5" r="2" />
        </svg>
      );
    case 'long':
      return (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <line x1="7" y1="6" x2="20" y2="6" />
          <line x1="4" y1="12.5" x2="20" y2="12.5" />
          <line x1="7" y1="18.5" x2="20" y2="18.5" />
          <circle cx="5" cy="6" r="2" />
          <circle cx="5" cy="18.5" r="2" />
          <path d="M 11.2 7.6 V 11.1 H 13.8" strokeWidth="1.4" />
        </svg>
      );
    case 'short':
      return (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <line x1="7" y1="5.5" x2="20" y2="5.5" />
          <line x1="4" y1="11.5" x2="20" y2="11.5" />
          <line x1="7" y1="18.5" x2="20" y2="18.5" />
          <circle cx="5" cy="5.5" r="2" />
          <circle cx="5" cy="18.5" r="2" />
          <text
            x="12.5"
            y="16.7"
            textAnchor="middle"
            fill="currentColor"
            stroke="none"
            fontSize="6"
            fontWeight="700"
            fontFamily="ui-sans-serif, system-ui, sans-serif"
          >
            S
          </text>
        </svg>
      );
    case 'eraser':
      return <Eraser className="w-[17px] h-[17px]" strokeWidth={1.6} />;
    case 'ray':
      return (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <line x1="6.5" y1="17.5" x2="10.5" y2="13.5" />
          <line x1="13.5" y1="10.5" x2="20" y2="4" />
          <circle cx="5" cy="19" r="2" />
          <circle cx="12" cy="12" r="2" />
        </svg>
      );
    case 'info_line':
      return (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <line x1="6.5" y1="17.5" x2="17.5" y2="6.5" />
          <circle cx="5" cy="19" r="2" />
          <circle cx="19" cy="5" r="2" />
          <rect x="12" y="14" width="8" height="5.5" rx="1.5" />
        </svg>
      );
    case 'extended':
      return (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <line x1="3.5" y1="20.5" x2="7.5" y2="16.5" />
          <line x1="10.5" y1="13.5" x2="13.5" y2="10.5" />
          <line x1="16.5" y1="7.5" x2="20.5" y2="3.5" />
          <circle cx="9" cy="15" r="2" />
          <circle cx="15" cy="9" r="2" />
        </svg>
      );
    case 'trend_angle':
      return (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <line x1="6.5" y1="17.5" x2="17.5" y2="6.5" />
          <line x1="7" y1="19" x2="20.5" y2="19" />
          <path d="M 11.5 19 A 6.5 6.5 0 0 0 9.6 14.4" />
          <circle cx="5" cy="19" r="2" />
          <circle cx="19" cy="5" r="2" />
        </svg>
      );
    case 'horizontal':
      return (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <line x1="3" y1="12" x2="10" y2="12" />
          <line x1="14" y1="12" x2="21" y2="12" />
          <circle cx="12" cy="12" r="2" />
        </svg>
      );
    case 'horizontal_ray':
      return (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <line x1="7" y1="12" x2="21" y2="12" />
          <circle cx="5" cy="12" r="2" />
        </svg>
      );
    case 'vertical':
      return (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <line x1="12" y1="3" x2="12" y2="10" />
          <line x1="12" y1="14" x2="12" y2="21" />
          <circle cx="12" cy="12" r="2" />
        </svg>
      );
    case 'crossline':
      return (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <line x1="3" y1="12" x2="10" y2="12" />
          <line x1="14" y1="12" x2="21" y2="12" />
          <line x1="12" y1="3" x2="12" y2="10" />
          <line x1="12" y1="14" x2="12" y2="21" />
          <circle cx="12" cy="12" r="2" />
        </svg>
      );
    case 'path':
      return <Spline className="w-[17px] h-[17px]" strokeWidth={1.6} />;
    case 'brush':
      return <Brush className="w-[17px] h-[17px]" strokeWidth={1.6} />;
    case 'text':
      return <Type className="w-[17px] h-[17px]" strokeWidth={1.6} />;
    case 'callout':
      return <MessageSquare className="w-[17px] h-[17px]" strokeWidth={1.6} />;
    case 'measure':
      return <Ruler className="w-[17px] h-[17px]" strokeWidth={1.6} />;
    default:
      return <TrendingUp className="w-[17px] h-[17px]" strokeWidth={1.6} />;
  }
}

export function FavoritesToolbar({
  visible,
  activeTool,
  favoriteTools,
  onSelectTool,
}: FavoritesToolbarProps) {
  const [pos, setPos] = useState<{ x: number; y: number }>(() => loadSavedPosition());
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
      const parent = barRef.current?.parentElement;
      const maxX = parent
        ? Math.max(8, parent.clientWidth - (barRef.current?.offsetWidth ?? 160) - 8)
        : 2000;
      const maxY = parent
        ? Math.max(8, parent.clientHeight - (barRef.current?.offsetHeight ?? 40) - 8)
        : 2000;
      setPos({
        x: Math.min(maxX, Math.max(8, draggingRef.current.origX + dx)),
        y: Math.min(maxY, Math.max(8, draggingRef.current.origY + dy)),
      });
    };
    const onMouseUp = () => {
      if (!draggingRef.current) return;
      draggingRef.current = null;
      setPos((latest) => {
        try {
          window.localStorage.setItem(FAVORITES_POS_KEY, JSON.stringify(latest));
        } catch {
          // Ignore storage error
        }
        return latest;
      });
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  if (!visible || favoriteTools.length === 0) return null;

  return (
    <div
      ref={barRef}
      style={{ left: pos.x, top: pos.y }}
      className="absolute z-20 flex items-center gap-0.5 px-1.5 py-1 rounded-[8px] bg-white/95 dark:bg-[#141720]/95 backdrop-blur-sm border border-slate-200 dark:border-white/[0.08] shadow-[0_6px_22px_rgba(0,0,0,0.45)] select-none"
    >
      {/* 2x4 Dot Drag Grip */}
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
        className="w-5 h-8 mr-0.5 flex items-center justify-center text-slate-400 dark:text-[#686C77] hover:text-slate-600 dark:hover:text-[#A3A7B3] cursor-grab active:cursor-grabbing"
      >
        <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor" aria-hidden="true">
          <circle cx="3" cy="2.5" r="1" />
          <circle cx="7" cy="2.5" r="1" />
          <circle cx="3" cy="6" r="1" />
          <circle cx="7" cy="6" r="1" />
          <circle cx="3" cy="9.5" r="1" />
          <circle cx="7" cy="9.5" r="1" />
          <circle cx="3" cy="13" r="1" />
          <circle cx="7" cy="13" r="1" />
        </svg>
      </button>

      {/* Starred Drawing Tools */}
      {favoriteTools.map((toolId) => {
        const meta = FAVORITABLE_TOOLS.find((t) => t.id === toolId);
        if (!meta) return null;
        const active = activeTool === toolId;
        return (
          <button
            key={toolId}
            type="button"
            onClick={() => onSelectTool(toolId)}
            title={meta.label}
            aria-label={meta.label}
            className={`w-8 h-8 rounded-[6px] flex items-center justify-center transition-colors cursor-pointer ${
              active
                ? 'bg-[#2962FF]/15 text-[#2962FF] dark:bg-[#2962FF]/22 dark:text-[#6694FF]'
                : 'text-slate-600 dark:text-[#D1D4DC] hover:bg-slate-100 dark:hover:bg-white/[0.08] hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {renderToolIcon(toolId)}
          </button>
        );
      })}
    </div>
  );
}
