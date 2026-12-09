import {
  ArrowUpRight,
  Brush,
  Check,
  ChevronRight,
  Crosshair,
  Eye,
  EyeOff,
  Heart,
  Layers,
  Lock,
  MessageSquare,
  PenTool,
  Redo2,
  Ruler,
  Spline,
  Square,
  Star,
  Trash2,
  Type,
  Undo2,
  Unlock,
  ZoomIn,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { DrawingToolType } from '../types/drawings';
import type { MagnetMode, MagnetStrength } from '../types/settings';

interface DrawingToolbarProps {
  activeTool: DrawingToolType;
  onSelectTool: (tool: DrawingToolType) => void;
  favoriteTools: DrawingToolType[];
  onToggleFavoriteTool: (tool: DrawingToolType) => void;
  magnetEnabled: boolean;
  magnetMode?: MagnetMode;
  magnetStrength?: MagnetStrength;
  onToggleMagnet: () => void;
  onSelectMagnetStrength?: (strength: MagnetStrength) => void;
  stayInDrawingMode: boolean;
  onToggleStayInDrawingMode: () => void;
  drawingsLocked: boolean;
  onToggleDrawingsLocked: () => void;
  drawingsHidden: boolean;
  onToggleDrawingsHidden: () => void;
  favoritesBarVisible: boolean;
  onToggleFavoritesBar: () => void;
  objectTreeOpen: boolean;
  onToggleObjectTree: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onZoomReset: () => void;
  onRemoveSelectedOrAll: () => void;
  hasSelection: boolean;
  drawingCount: number;
}

type GroupMenu = 'lines' | 'fib' | 'shapes' | 'annotations' | 'positions' | 'magnet' | null;

interface ToolOption {
  id: DrawingToolType;
  label: string;
  shortcut?: string;
  icon: React.ComponentType<{ className?: string }>;
}

function WeakMagnetSvg({ className = 'w-[25px] h-[25px]' }: { className?: string }) {
  return (
    <svg
      width="25"
      height="25"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M6 15v-5a6 6 0 0 1 12 0v5" />
      <path d="M6 15h3v4H6z" />
      <path d="M15 15h3v4h-3z" />
    </svg>
  );
}

function StrongMagnetSvg({ className = 'w-[25px] h-[25px]' }: { className?: string }) {
  return (
    <svg
      width="25"
      height="25"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M6 14.5v-5a6 6 0 0 1 12 0v5" />
      <path d="M6 14.5h3v4H6z" fill="currentColor" />
      <path d="M15 14.5h3v4h-3z" fill="currentColor" />
      <path d="M12.6 12.2l-1.9 2.7h1.7l-.7 2.6 2.2-2.9h-1.7z" fill="currentColor" stroke="none" />
    </svg>
  );
}

function TrendlineSvg({ className = 'w-[18px] h-[18px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className={className}>
      <line x1="6.5" y1="17.5" x2="17.5" y2="6.5" />
      <circle cx="5" cy="19" r="2" />
      <circle cx="19" cy="5" r="2" />
    </svg>
  );
}

function RaySvg({ className = 'w-[18px] h-[18px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className={className}>
      <line x1="6.5" y1="17.5" x2="10.5" y2="13.5" />
      <line x1="13.5" y1="10.5" x2="20" y2="4" />
      <circle cx="5" cy="19" r="2" />
      <circle cx="12" cy="12" r="2" />
    </svg>
  );
}

function InfoLineSvg({ className = 'w-[18px] h-[18px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className={className}>
      <line x1="6.5" y1="17.5" x2="17.5" y2="6.5" />
      <circle cx="5" cy="19" r="2" />
      <circle cx="19" cy="5" r="2" />
      <rect x="12" y="14" width="8" height="5.5" rx="1.5" />
    </svg>
  );
}

function ExtendedLineSvg({ className = 'w-[18px] h-[18px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className={className}>
      <line x1="3.5" y1="20.5" x2="7.5" y2="16.5" />
      <line x1="10.5" y1="13.5" x2="13.5" y2="10.5" />
      <line x1="16.5" y1="7.5" x2="20.5" y2="3.5" />
      <circle cx="9" cy="15" r="2" />
      <circle cx="15" cy="9" r="2" />
    </svg>
  );
}

function TrendAngleSvg({ className = 'w-[18px] h-[18px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className={className}>
      <line x1="6.5" y1="17.5" x2="17.5" y2="6.5" />
      <line x1="7" y1="19" x2="20.5" y2="19" />
      <path d="M 11.5 19 A 6.5 6.5 0 0 0 9.6 14.4" />
      <circle cx="5" cy="19" r="2" />
      <circle cx="19" cy="5" r="2" />
    </svg>
  );
}

function HorizontalLineSvg({ className = 'w-[18px] h-[18px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className={className}>
      <line x1="3" y1="12" x2="10" y2="12" />
      <line x1="14" y1="12" x2="21" y2="12" />
      <circle cx="12" cy="12" r="2" />
    </svg>
  );
}

function HorizontalRaySvg({ className = 'w-[18px] h-[18px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className={className}>
      <line x1="7" y1="12" x2="21" y2="12" />
      <circle cx="5" cy="12" r="2" />
    </svg>
  );
}

function VerticalLineSvg({ className = 'w-[18px] h-[18px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className={className}>
      <line x1="12" y1="3" x2="12" y2="10" />
      <line x1="12" y1="14" x2="12" y2="21" />
      <circle cx="12" cy="12" r="2" />
    </svg>
  );
}

function CrosslineSvg({ className = 'w-[18px] h-[18px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className={className}>
      <line x1="3" y1="12" x2="10" y2="12" />
      <line x1="14" y1="12" x2="21" y2="12" />
      <line x1="12" y1="3" x2="12" y2="10" />
      <line x1="12" y1="14" x2="12" y2="21" />
      <circle cx="12" cy="12" r="2" />
    </svg>
  );
}

function FibRetracementSvg({ className = 'w-[18px] h-[18px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className={className}>
      <line x1="3.5" y1="5" x2="6.1" y2="5" />
      <circle cx="8" cy="5" r="1.9" />
      <line x1="9.9" y1="5" x2="20.5" y2="5" />
      <line x1="3.5" y1="9.6" x2="20.5" y2="9.6" />
      <line x1="3.5" y1="14.4" x2="20.5" y2="14.4" />
      <line x1="3.5" y1="19" x2="14.1" y2="19" />
      <circle cx="16" cy="19" r="1.9" />
      <line x1="17.9" y1="19" x2="20.5" y2="19" />
    </svg>
  );
}

function LongPositionSvg({ className = 'w-[18px] h-[18px]' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <rect x="4" y="4" width="16" height="10.5" fill="currentColor" fillOpacity="0.2" stroke="none" />
      <rect x="4" y="14.5" width="16" height="5.5" fill="currentColor" fillOpacity="0.08" stroke="none" />
      <line x1="4" y1="4" x2="20" y2="4" />
      <line x1="4" y1="20" x2="20" y2="20" />
      <line x1="5.8" y1="14.5" x2="18.2" y2="14.5" />
      <circle cx="4" cy="14.5" r="1.8" />
      <circle cx="20" cy="14.5" r="1.8" />
      <line x1="7.5" y1="12" x2="16.5" y2="6.5" />
      <polyline points="13.5 6.2 16.5 6.5 15.8 9.4" />
    </svg>
  );
}

function ShortPositionSvg({ className = 'w-[18px] h-[18px]' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <rect x="4" y="4" width="16" height="5.5" fill="currentColor" fillOpacity="0.08" stroke="none" />
      <rect x="4" y="9.5" width="16" height="10.5" fill="currentColor" fillOpacity="0.2" stroke="none" />
      <line x1="4" y1="4" x2="20" y2="4" />
      <line x1="4" y1="20" x2="20" y2="20" />
      <line x1="5.8" y1="9.5" x2="18.2" y2="9.5" />
      <circle cx="4" cy="9.5" r="1.8" />
      <circle cx="20" cy="9.5" r="1.8" />
      <line x1="7.5" y1="12" x2="16.5" y2="17.5" />
      <polyline points="15.8 14.6 16.5 17.5 13.5 17.8" />
    </svg>
  );
}

const LINE_TOOLS: ToolOption[] = [
  { id: 'trendline', label: 'Trendline', shortcut: 'Alt + T', icon: TrendlineSvg },
  { id: 'ray', label: 'Ray', icon: RaySvg },
  { id: 'info_line', label: 'Info line', icon: InfoLineSvg },
  { id: 'extended', label: 'Extended line', icon: ExtendedLineSvg },
  { id: 'trend_angle', label: 'Trend angle', icon: TrendAngleSvg },
  { id: 'horizontal', label: 'Horizontal line', shortcut: 'Alt + H', icon: HorizontalLineSvg },
  { id: 'horizontal_ray', label: 'Horizontal ray', shortcut: 'Alt + J', icon: HorizontalRaySvg },
  { id: 'vertical', label: 'Vertical line', shortcut: 'Alt + V', icon: VerticalLineSvg },
  { id: 'crossline', label: 'Crossline', shortcut: 'Alt + C', icon: CrosslineSvg },
];

const SHAPE_TOOLS: ToolOption[] = [
  { id: 'rectangle', label: 'Rectangle / Zone', icon: Square },
  { id: 'arrow', label: 'Arrow', icon: ArrowUpRight },
  { id: 'path', label: 'Path (Multi-point)', icon: Spline },
  { id: 'brush', label: 'Brush', icon: Brush },
];

const ANNOTATION_TOOLS: ToolOption[] = [
  { id: 'text', label: 'Text Note', icon: Type },
  { id: 'callout', label: 'Callout', icon: MessageSquare },
];

const POSITION_TOOLS: ToolOption[] = [
  { id: 'long', label: 'Long Position', icon: LongPositionSvg },
  { id: 'short', label: 'Short Position', icon: ShortPositionSvg },
];

export function DrawingToolbar({
  activeTool,
  onSelectTool,
  favoriteTools,
  onToggleFavoriteTool,
  magnetEnabled,
  magnetMode,
  magnetStrength = 'weak',
  onToggleMagnet,
  onSelectMagnetStrength,
  stayInDrawingMode,
  onToggleStayInDrawingMode,
  drawingsLocked,
  onToggleDrawingsLocked,
  drawingsHidden,
  onToggleDrawingsHidden,
  favoritesBarVisible,
  onToggleFavoritesBar,
  objectTreeOpen,
  onToggleObjectTree,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onZoomReset,
  onRemoveSelectedOrAll,
  hasSelection,
  drawingCount,
}: DrawingToolbarProps) {
  const [openMenu, setOpenMenu] = useState<GroupMenu>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const [lastLineTool, setLastLineTool] = useState<DrawingToolType>('trendline');
  const [lastShapeTool, setLastShapeTool] = useState<DrawingToolType>('rectangle');
  const [lastAnnotationTool, setLastAnnotationTool] = useState<DrawingToolType>('text');
  const [lastPosTool, setLastPosTool] = useState<DrawingToolType>('long');
  const railRef = useRef<HTMLDivElement | null>(null);

  const toggleMenu = (menu: Exclude<GroupMenu, null>, anchorEl: HTMLElement | null) => {
    setOpenMenu((current) => {
      if (current === menu) {
        setMenuPos(null);
        return null;
      }
      const rect = anchorEl?.getBoundingClientRect() ?? railRef.current?.getBoundingClientRect();
      if (rect) {
        const estimatedHeight = menu === 'lines' ? 360 : 180;
        const maxTop = Math.max(8, window.innerHeight - estimatedHeight - 12);
        setMenuPos({
          top: Math.max(8, Math.min(rect.top, maxTop)),
          left: (railRef.current?.getBoundingClientRect().right ?? rect.right) + 6,
        });
      }
      return menu;
    });
  };

  useEffect(() => {
    if (LINE_TOOLS.some((t) => t.id === activeTool)) {
      setLastLineTool(activeTool);
    } else if (SHAPE_TOOLS.some((t) => t.id === activeTool)) {
      setLastShapeTool(activeTool);
    } else if (ANNOTATION_TOOLS.some((t) => t.id === activeTool)) {
      setLastAnnotationTool(activeTool);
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
    const handleResize = () => setOpenMenu(null);
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  const isLineActive = LINE_TOOLS.some((t) => t.id === activeTool);
  const isShapeActive = SHAPE_TOOLS.some((t) => t.id === activeTool);
  const isAnnotationActive = ANNOTATION_TOOLS.some((t) => t.id === activeTool);
  const isPosActive = activeTool === 'long' || activeTool === 'short';

  const btnBase =
    'relative w-9 h-9 rounded flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2962FF]';
  const btnInactive =
    'text-slate-500 dark:text-[#8693A6] hover:text-slate-900 dark:hover:text-[#E6ECF5] hover:bg-slate-100 dark:hover:bg-[#1A2232]';
  const btnActive =
    'bg-[#2962FF]/15 text-[#2962FF] dark:bg-[#2962FF]/20 dark:text-[#6694FF]';

  const activeLineOption = LINE_TOOLS.find((t) => t.id === lastLineTool) ?? LINE_TOOLS[0];
  const ActiveLineIcon = activeLineOption.icon;

  const activeShapeOption = SHAPE_TOOLS.find((t) => t.id === lastShapeTool) ?? SHAPE_TOOLS[0];
  const ActiveShapeIcon = activeShapeOption.icon;

  const activeAnnotOption =
    ANNOTATION_TOOLS.find((t) => t.id === lastAnnotationTool) ?? ANNOTATION_TOOLS[0];
  const ActiveAnnotIcon = activeAnnotOption.icon;

  const activePosOption =
    POSITION_TOOLS.find((t) => t.id === lastPosTool) ?? POSITION_TOOLS[0];
  const ActivePosIcon = activePosOption.icon;

  const renderGroupDropdown = (
    items: ToolOption[],
    widthClass = 'w-52',
    sectionHeader?: string
  ) => {
    if (!menuPos) return null;
    return (
      <div
        style={{ top: menuPos.top, left: menuPos.left }}
        className={`fixed z-50 ${widthClass} py-1.5 bg-white dark:bg-[#1E222D] border border-slate-200 dark:border-[#2A2E39] rounded-md shadow-2xl`}
      >
        {sectionHeader && (
          <div className="px-3 pt-1 pb-1.5 text-[10px] font-medium tracking-wider uppercase text-slate-400 dark:text-[#787B86] select-none">
            {sectionHeader}
          </div>
        )}
        {items.map((t) => {
          const Icon = t.icon;
          const active = activeTool === t.id;
          const isFav = favoriteTools.includes(t.id);
          return (
            <div
              key={t.id}
              className={`group flex items-center justify-between px-3 py-1.5 text-[13px] transition-colors ${
                active
                  ? 'bg-[#2962FF]/15 text-[#2962FF] dark:text-[#E6ECF5] font-medium'
                  : 'text-slate-700 dark:text-[#D1D4DC] hover:bg-slate-100 dark:hover:bg-[#2A2E39]'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  onSelectTool(t.id);
                  setOpenMenu(null);
                }}
                className="flex-1 flex items-center gap-3 text-left cursor-pointer min-w-0"
              >
                <Icon className="w-[18px] h-[18px] shrink-0 text-slate-500 dark:text-[#B2B5BE]" />
                <span className="truncate">{t.label}</span>
              </button>
              <div className="flex items-center gap-2.5 shrink-0 ml-2">
                {t.shortcut && (
                  <span className="text-[11px] text-slate-400 dark:text-[#787B86] font-normal tabular-nums">
                    {t.shortcut}
                  </span>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFavoriteTool(t.id);
                  }}
                  title={isFav ? 'Remove from Favorites' : 'Add to Favorites'}
                  aria-label={isFav ? `Unstar ${t.label}` : `Star ${t.label}`}
                  className={`p-0.5 rounded cursor-pointer transition-opacity ${
                    isFav
                      ? 'opacity-100 text-amber-400 dark:text-white'
                      : 'opacity-0 group-hover:opacity-100 text-slate-300 dark:text-[#787B86] hover:text-amber-400 dark:hover:text-white'
                  }`}
                >
                  <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400 dark:fill-white' : ''}`} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <aside
      ref={railRef}
      aria-label="Drawing tools"
      className="relative w-12 shrink-0 flex flex-col bg-white dark:bg-[#0B0E14] border-r border-slate-200 dark:border-[#1E2634] select-none z-30"
    >
      <div
        onScroll={() => setOpenMenu(null)}
        className="flex-1 w-full min-h-0 flex flex-col items-center justify-between py-2 overflow-y-auto overflow-x-hidden no-scrollbar"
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
            <Crosshair className="w-[25px] h-[25px]" strokeWidth={1.6} />
          </button>

          {/* 2. Lines Group (Default: Trendline) */}
          <div className="relative flex items-center justify-center">
            <button
              type="button"
              onClick={() => {
                onSelectTool(lastLineTool);
                setOpenMenu(null);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                toggleMenu('lines', e.currentTarget);
              }}
              title={`${activeLineOption.label} (Click corner arrow for more)`}
              aria-label="Line drawing tools"
              className={`${btnBase} ${isLineActive ? btnActive : btnInactive}`}
            >
              <ActiveLineIcon className="w-[25px] h-[25px]" />
              <span
                role="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleMenu('lines', e.currentTarget.parentElement);
                }}
                aria-label="More line tools"
                className="absolute right-0 bottom-0 p-0.5 text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <ChevronRight className="w-2.5 h-2.5 rotate-45" />
              </span>
            </button>
          </div>

          {/* 3. Fibonacci Retracement */}
          <div className="relative flex items-center justify-center">
            <button
              type="button"
              onClick={() => {
                onSelectTool('fib');
                setOpenMenu(null);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                toggleMenu('fib', e.currentTarget);
              }}
              title="Fib Retracement"
              aria-label="Fib Retracement"
              className={`${btnBase} ${activeTool === 'fib' ? btnActive : btnInactive}`}
            >
              <FibRetracementSvg className="w-[25px] h-[25px]" />
              <span
                role="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleMenu('fib', e.currentTarget.parentElement);
                }}
                aria-label="More Fib tools"
                className="absolute right-0 bottom-0 p-0.5 text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <ChevronRight className="w-2.5 h-2.5 rotate-45" />
              </span>
            </button>
          </div>

          {/* 4. Shapes & Paths Group (Rectangle, Arrow, Path, Brush) */}
          <div className="relative flex items-center justify-center">
            <button
              type="button"
              onClick={() => {
                onSelectTool(lastShapeTool);
                setOpenMenu(null);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                toggleMenu('shapes', e.currentTarget);
              }}
              title={`${activeShapeOption.label} (Rectangle / Arrow / Path / Brush)`}
              aria-label="Shape and path tools"
              className={`${btnBase} ${isShapeActive ? btnActive : btnInactive}`}
            >
              <ActiveShapeIcon className="w-[25px] h-[25px]" />
              <span
                role="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleMenu('shapes', e.currentTarget.parentElement);
                }}
                aria-label="More shape tools"
                className="absolute right-0 bottom-0 p-0.5 text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <ChevronRight className="w-2.5 h-2.5 rotate-45" />
              </span>
            </button>
          </div>

          {/* 5. Long / Short Position (R:R & Lot Calc) */}
          <div className="relative flex items-center justify-center">
            <button
              type="button"
              onClick={() => {
                onSelectTool(lastPosTool);
                setOpenMenu(null);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                toggleMenu('positions', e.currentTarget);
              }}
              title="Long / Short Position (R:R)"
              aria-label="Long or Short position tool"
              className={`${btnBase} ${isPosActive ? btnActive : btnInactive}`}
            >
              <ActivePosIcon className="w-[25px] h-[25px]" />
              <span
                role="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleMenu('positions', e.currentTarget.parentElement);
                }}
                aria-label="More position tools"
                className="absolute right-0 bottom-0 p-0.5 text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <ChevronRight className="w-2.5 h-2.5 rotate-45" />
              </span>
            </button>
          </div>

          {/* 6. Annotations Group (Text Note, Callout) */}
          <div className="relative flex items-center justify-center">
            <button
              type="button"
              onClick={() => {
                onSelectTool(lastAnnotationTool);
                setOpenMenu(null);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                toggleMenu('annotations', e.currentTarget);
              }}
              title={`${activeAnnotOption.label} (Text / Callout)`}
              aria-label="Annotation tools"
              className={`${btnBase} ${isAnnotationActive ? btnActive : btnInactive}`}
            >
              <ActiveAnnotIcon className="w-[25px] h-[25px]" />
              <span
                role="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleMenu('annotations', e.currentTarget.parentElement);
                }}
                aria-label="More annotation tools"
                className="absolute right-0 bottom-0 p-0.5 text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <ChevronRight className="w-2.5 h-2.5 rotate-45" />
              </span>
            </button>
          </div>

        {/* 7. Toggle Favorites Quick Bar */}
        <button
          type="button"
          onClick={onToggleFavoritesBar}
          title={favoritesBarVisible ? 'Hide Favorites Toolbar' : 'Show Favorites Toolbar'}
          aria-label="Toggle favorites toolbar"
          aria-pressed={favoritesBarVisible}
          className={`${btnBase} ${favoritesBarVisible ? btnActive : btnInactive}`}
        >
          <Heart className="w-[25px] h-[25px]" strokeWidth={1.6} />
        </button>

        <div className="w-5 h-px bg-slate-200 dark:bg-[#1E2634] my-1" />

        {/* 8. Measure / Ruler */}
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
          <Ruler className="w-[25px] h-[25px]" strokeWidth={1.6} />
        </button>

        {/* 9. Reset Zoom */}
        <button
          type="button"
          onClick={onZoomReset}
          title="Reset Chart Zoom (R)"
          aria-label="Reset zoom"
          className={`${btnBase} ${btnInactive}`}
        >
          <ZoomIn className="w-[25px] h-[25px]" strokeWidth={1.6} />
        </button>

        <div className="w-5 h-px bg-slate-200 dark:bg-[#1E2634] my-1" />

        {/* 10. Magnet Mode (Weak / Strong) */}
        {(() => {
          const effectiveMode: MagnetMode =
            magnetMode ?? (magnetEnabled ? magnetStrength : 'off');
          const showStrongIcon =
            effectiveMode === 'strong' ||
            (effectiveMode === 'off' && magnetStrength === 'strong');
          const title =
            effectiveMode === 'strong'
              ? 'Strong Magnet On (Always snap to OHLC)'
              : effectiveMode === 'weak'
                ? 'Weak Magnet On (Snap near OHLC)'
                : 'Magnet Off (Hold Ctrl for Strong Magnet)';

          return (
            <div className="relative flex items-center justify-center">
              <button
                type="button"
                onClick={() => {
                  onToggleMagnet();
                  setOpenMenu(null);
                }}
                onContextMenu={(e) => {
                  if (!onSelectMagnetStrength) return;
                  e.preventDefault();
                  toggleMenu('magnet', e.currentTarget);
                }}
                title={title}
                aria-label="Magnet mode"
                aria-pressed={effectiveMode !== 'off'}
                className={`${btnBase} ${effectiveMode !== 'off' ? btnActive : btnInactive}`}
              >
                {showStrongIcon ? (
                  <StrongMagnetSvg className="w-[25px] h-[25px]" />
                ) : (
                  <WeakMagnetSvg className="w-[25px] h-[25px]" />
                )}
                {onSelectMagnetStrength && (
                  <span
                    role="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleMenu('magnet', e.currentTarget.parentElement);
                    }}
                    aria-label="Magnet strength options"
                    className="absolute right-0 bottom-0 p-0.5 text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  >
                    <ChevronRight className="w-2.5 h-2.5 rotate-45" />
                  </span>
                )}
              </button>
            </div>
          );
        })()}

        {/* 11. Stay in Drawing Mode */}
        <button
          type="button"
          onClick={onToggleStayInDrawingMode}
          title={stayInDrawingMode ? 'Stay in Drawing Mode: On' : 'Stay in Drawing Mode: Off'}
          aria-label="Stay in drawing mode"
          aria-pressed={stayInDrawingMode}
          className={`${btnBase} ${stayInDrawingMode ? btnActive : btnInactive}`}
        >
          <PenTool className="w-[25px] h-[25px]" strokeWidth={1.6} />
        </button>

        {/* 12. Lock All Drawings */}
        <button
          type="button"
          onClick={onToggleDrawingsLocked}
          title={drawingsLocked ? 'Unlock Drawings' : 'Lock All Drawings'}
          aria-label="Lock all drawings"
          aria-pressed={drawingsLocked}
          className={`${btnBase} ${drawingsLocked ? btnActive : btnInactive}`}
        >
          {drawingsLocked ? (
            <Lock className="w-[25px] h-[25px]" strokeWidth={1.6} />
          ) : (
            <Unlock className="w-[25px] h-[25px]" strokeWidth={1.6} />
          )}
        </button>

        {/* 13. Hide All Drawings */}
        <button
          type="button"
          onClick={onToggleDrawingsHidden}
          title={drawingsHidden ? 'Show Drawings' : 'Hide All Drawings'}
          aria-label="Hide all drawings"
          aria-pressed={drawingsHidden}
          className={`${btnBase} ${drawingsHidden ? btnActive : btnInactive}`}
        >
          {drawingsHidden ? (
            <EyeOff className="w-[25px] h-[25px]" strokeWidth={1.6} />
          ) : (
            <Eye className="w-[25px] h-[25px]" strokeWidth={1.6} />
          )}
        </button>

        {/* 14. Undo / Redo */}
        <div className="w-5 h-px bg-slate-200 dark:bg-[#1E2634] my-1" />

        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo Drawing (Ctrl+Z)"
          aria-label="Undo"
          className={`${btnBase} ${
            canUndo ? btnInactive : 'text-slate-300 dark:text-slate-700 cursor-not-allowed'
          }`}
        >
          <Undo2 className="w-[25px] h-[25px]" strokeWidth={1.6} />
        </button>

        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo Drawing (Ctrl+Y)"
          aria-label="Redo"
          className={`${btnBase} ${
            canRedo ? btnInactive : 'text-slate-300 dark:text-slate-700 cursor-not-allowed'
          }`}
        >
          <Redo2 className="w-[25px] h-[25px]" strokeWidth={1.6} />
        </button>
      </div>

      {/* Bottom: Object Tree & Trash */}
      <div className="flex flex-col items-center gap-1 pt-2 border-t border-slate-200 dark:border-[#1E2634] w-full">
        <button
          type="button"
          onClick={onToggleObjectTree}
          title="Object Tree / Layers"
          aria-label="Object Tree"
          aria-pressed={objectTreeOpen}
          className={`${btnBase} ${objectTreeOpen ? btnActive : btnInactive}`}
        >
          <Layers className="w-[17px] h-[17px]" strokeWidth={1.6} />
        </button>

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
      </div>

      {/* Floating Group Dropdowns (rendered outside overflow-y-auto so they open over the Chart area) */}
      {openMenu === 'lines' && renderGroupDropdown(LINE_TOOLS, 'w-[260px]', 'LINES')}
      {openMenu === 'fib' &&
        renderGroupDropdown(
          [{ id: 'fib', label: 'Fib Retracement', icon: FibRetracementSvg }],
          'w-52',
          'FIBONACCI'
        )}
      {openMenu === 'shapes' && renderGroupDropdown(SHAPE_TOOLS, 'w-52', 'SHAPES')}
      {openMenu === 'annotations' && renderGroupDropdown(ANNOTATION_TOOLS, 'w-44', 'TEXT')}
      {openMenu === 'positions' && menuPos && (
        <div
          style={{ top: menuPos.top, left: menuPos.left }}
          className="fixed z-50 w-48 py-1.5 bg-white dark:bg-[#1E222D] border border-slate-200 dark:border-[#2A2E39] rounded-md shadow-2xl"
        >
          <div className="px-3 pt-1 pb-1.5 text-[10px] font-medium tracking-wider uppercase text-slate-400 dark:text-[#787B86] select-none">
            PREDICTION & RISK
          </div>
          {POSITION_TOOLS.map((t) => {
            const Icon = t.icon;
            const active = activeTool === t.id;
            const isFav = favoriteTools.includes(t.id);
            return (
              <div
                key={t.id}
                className={`group flex items-center justify-between px-3 py-1.5 text-[13px] transition-colors ${
                  active
                    ? 'bg-[#2962FF]/15 text-[#2962FF] dark:text-[#E6ECF5] font-medium'
                    : 'text-slate-700 dark:text-[#D1D4DC] hover:bg-slate-100 dark:hover:bg-[#2A2E39]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectTool(t.id);
                    setOpenMenu(null);
                  }}
                  className="flex-1 flex items-center gap-3 text-left cursor-pointer"
                >
                  <Icon className="w-[18px] h-[18px] shrink-0 text-slate-500 dark:text-[#B2B5BE]" />
                  <span>{t.label}</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFavoriteTool(t.id);
                  }}
                  title={isFav ? 'Remove from Favorites' : 'Add to Favorites'}
                  className={`p-0.5 rounded cursor-pointer transition-opacity ${
                    isFav
                      ? 'opacity-100 text-amber-400 dark:text-white'
                      : 'opacity-0 group-hover:opacity-100 text-slate-300 dark:text-[#787B86] hover:text-amber-400 dark:hover:text-white'
                  }`}
                >
                  <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400 dark:fill-white' : ''}`} />
                </button>
              </div>
            );
          })}
        </div>
      )}
      {openMenu === 'magnet' && menuPos && onSelectMagnetStrength && (
        <div
          style={{ top: menuPos.top, left: menuPos.left }}
          className="fixed z-50 w-52 py-1.5 bg-white dark:bg-[#1E222D] border border-slate-200 dark:border-[#2A2E39] rounded-md shadow-2xl"
        >
          <div className="px-3 pt-1 pb-1.5 text-[10px] font-medium tracking-wider uppercase text-slate-400 dark:text-[#787B86] select-none">
            MAGNET
          </div>
          {(
            [
              {
                id: 'weak' as const,
                label: 'Weak Magnet',
                icon: WeakMagnetSvg,
              },
              {
                id: 'strong' as const,
                label: 'Strong Magnet',
                icon: StrongMagnetSvg,
              },
            ] as const
          ).map((opt) => {
            const Icon = opt.icon;
            const selected = magnetStrength === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onSelectMagnetStrength(opt.id);
                  setOpenMenu(null);
                }}
                className={`w-full flex items-center justify-between px-3 py-1.5 text-[13px] text-left transition-colors cursor-pointer ${
                  selected
                    ? 'bg-[#2962FF]/15 text-[#2962FF] dark:text-[#E6ECF5] font-medium'
                    : 'text-slate-700 dark:text-[#D1D4DC] hover:bg-slate-100 dark:hover:bg-[#2A2E39]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-[18px] h-[18px] shrink-0 text-slate-500 dark:text-[#B2B5BE]" />
                  <span>{opt.label}</span>
                </span>
                {selected && <Check className="w-3.5 h-3.5 text-[#2962FF] shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </aside>
  );
}
