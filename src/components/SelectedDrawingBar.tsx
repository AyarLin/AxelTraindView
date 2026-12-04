import { Copy, EyeOff, Lock, SlidersHorizontal, Trash2, Unlock } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  DRAWING_TOOL_LABELS,
  type DrawingItem,
  type DrawingLineStyle,
} from '../types/drawings';

const SELECTED_BAR_POS_KEY = 'vantagefx:selected-drawing-bar-pos:v1';

interface SelectedDrawingBarProps {
  items: DrawingItem[];
  onUpdate: (ids: string[], patch: Partial<DrawingItem>) => void;
  onOpenSettings: (id: string) => void;
  onClone: (ids: string[]) => void;
  onDelete: (ids: string[]) => void;
}

type ActivePopover = 'color' | 'width' | 'style' | 'font' | 'more' | null;

const QUICK_COLORS = [
  '#E6ECF5',
  '#2962FF',
  '#089981',
  '#F23645',
  '#F59E0B',
  '#A855F7',
  '#06B6D4',
  '#94A3B8',
];

function loadSavedPos(): { x: number; y: number } | null {
  try {
    const raw = window.localStorage.getItem(SELECTED_BAR_POS_KEY);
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
  return null;
}

function LinePreviewSvg({
  width = 1.5,
  style = 'solid',
}: {
  width?: number;
  style?: DrawingLineStyle;
}) {
  const dash =
    style === 'dashed' ? '5 3' : style === 'dotted' ? '1.5 2.5' : undefined;
  return (
    <svg width="18" height="14" viewBox="0 0 18 14" fill="none" aria-hidden="true">
      <line
        x1="1"
        y1="7"
        x2="17"
        y2="7"
        stroke="currentColor"
        strokeWidth={Math.min(4, Math.max(1, width))}
        strokeDasharray={dash}
        strokeLinecap={style === 'dotted' ? 'round' : 'butt'}
      />
    </svg>
  );
}

export function SelectedDrawingBar({
  items,
  onUpdate,
  onOpenSettings,
  onClone,
  onDelete,
}: SelectedDrawingBarProps) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(() => loadSavedPos());
  const [openPopover, setOpenPopover] = useState<ActivePopover>(null);
  const [openUpward, setOpenUpward] = useState<boolean>(true);
  const barRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    setOpenPopover(null);
  }, [items.length, items[0]?.id]);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!draggingRef.current) return;
      const dx = e.clientX - draggingRef.current.startX;
      const dy = e.clientY - draggingRef.current.startY;
      const parent = barRef.current?.parentElement;
      const maxX = parent
        ? Math.max(8, parent.clientWidth - (barRef.current?.offsetWidth ?? 240) - 8)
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
        if (latest) {
          try {
            window.localStorage.setItem(SELECTED_BAR_POS_KEY, JSON.stringify(latest));
          } catch {
            // Ignore storage error
          }
        }
        return latest;
      });
    };
    const onOutside = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenPopover(null);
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

  if (items.length === 0) return null;

  const isMulti = items.length > 1;
  const first = items[0];
  const ids = items.map((d) => d.id);
  const allPosition = items.every((d) => d.type === 'long' || d.type === 'short');
  const allTextLike = items.every((d) => d.type === 'text' || d.type === 'callout');
  const allNoLineStyle = items.every(
    (d) => d.type === 'long' || d.type === 'short' || d.type === 'text' || d.type === 'brush'
  );
  const allLocked = items.every((d) => Boolean(d.locked));
  const hasUnlocked = items.some((d) => !d.locked);
  const commonColor = items.every((d) => d.color.toUpperCase() === first.color.toUpperCase())
    ? first.color.toUpperCase()
    : first.color.toUpperCase();
  const commonWidth = items.every((d) => d.lineWidth === first.lineWidth) ? first.lineWidth : null;
  const firstStyle = first.lineStyle ?? 'solid';
  const commonStyle = items.every((d) => (d.lineStyle ?? 'solid') === firstStyle)
    ? firstStyle
    : 'solid';
  const firstFontSize = first.fontSize ?? (first.type === 'callout' ? 12 : 13);

  const togglePopover = (target: Exclude<ActivePopover, null>) => {
    if (barRef.current?.parentElement) {
      const barRect = barRef.current.getBoundingClientRect();
      const parentRect = barRef.current.parentElement.getBoundingClientRect();
      const spaceAbove = barRect.top - parentRect.top;
      setOpenUpward(spaceAbove > 160);
    } else {
      setOpenUpward(true);
    }
    setOpenPopover((cur) => (cur === target ? null : target));
  };

  const handleStartDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    setOpenPopover(null);
    const el = barRef.current;
    const parent = el?.parentElement;
    let origX = pos?.x ?? 120;
    let origY = pos?.y ?? 58;
    if (!pos && el && parent) {
      const elRect = el.getBoundingClientRect();
      const parentRect = parent.getBoundingClientRect();
      origX = Math.max(8, Math.round(elRect.left - parentRect.left));
      origY = Math.max(8, Math.round(elRect.top - parentRect.top));
      setPos({ x: origX, y: origY });
    }
    draggingRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX,
      origY,
    };
  };

  const btnCls = (active = false) =>
    `h-8 min-w-[32px] px-1.5 rounded-[6px] flex items-center justify-center transition-colors cursor-pointer ${
      active
        ? 'bg-[#2962FF]/15 text-[#2962FF] dark:bg-[#2962FF]/22 dark:text-[#6694FF]'
        : 'text-slate-600 dark:text-[#D1D4DC] hover:bg-slate-100 dark:hover:bg-white/[0.08] hover:text-slate-900 dark:hover:text-white'
    }`;

  const popoverPosCls = openUpward ? 'bottom-10' : 'top-10';
  const popoverSurfaceCls =
    'absolute z-40 rounded-[8px] bg-white/95 dark:bg-[#141720]/95 backdrop-blur-sm border border-slate-200 dark:border-white/[0.08] shadow-[0_10px_28px_rgba(0,0,0,0.45)]';

  return (
    <div
      ref={barRef}
      style={pos ? { left: pos.x, top: pos.y } : undefined}
      onMouseDown={(e) => e.stopPropagation()}
      aria-label={isMulti ? `${items.length} selected drawings` : DRAWING_TOOL_LABELS[first.type]}
      className={`absolute z-20 flex items-center gap-0.5 px-1.5 py-1 rounded-[8px] bg-white/95 dark:bg-[#141720]/95 backdrop-blur-sm border border-slate-200 dark:border-white/[0.08] shadow-[0_6px_22px_rgba(0,0,0,0.45)] select-none ${
        pos ? '' : 'bottom-9 left-1/2 -translate-x-1/2'
      }`}
    >
      {/* 2x4 Dot Drag Grip */}
      <button
        type="button"
        onMouseDown={handleStartDrag}
        title="Drag toolbar"
        aria-label="Drag selected object toolbar"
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

      {/* Color Picker (Pencil with active color bar underneath) */}
      {!allPosition && (
        <div className="relative">
          <button
            type="button"
            onClick={() => togglePopover('color')}
            title="Line color"
            aria-label="Line color"
            className={btnCls(openPopover === 'color')}
          >
            <span className="flex flex-col items-center justify-center gap-[2px]">
              <svg
                width="16"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                <path d="m14 6 4 4" />
              </svg>
              <span
                className="w-4 h-[3px] rounded-full"
                style={{ backgroundColor: commonColor }}
              />
            </span>
          </button>

          {openPopover === 'color' && (
            <div className={`${popoverSurfaceCls} ${popoverPosCls} left-0 p-2.5 w-[178px] space-y-2.5`}>
              <div className="grid grid-cols-4 gap-1.5">
                {QUICK_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      onUpdate(ids, { color: c });
                      setOpenPopover(null);
                    }}
                    style={{ backgroundColor: c }}
                    aria-label={`Color ${c}`}
                    className={`w-7 h-7 rounded-[6px] border cursor-pointer transition-transform hover:scale-105 ${
                      commonColor === c
                        ? 'ring-2 ring-[#2962FF] border-white dark:border-[#141720]'
                        : 'border-slate-300 dark:border-white/15'
                    }`}
                  />
                ))}
              </div>
              <label className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-white/[0.08] text-[11px] text-slate-600 dark:text-[#9AA5B8] cursor-pointer">
                <span>Custom color</span>
                <span className="inline-flex items-center gap-1.5 font-mono">
                  <span
                    className="w-4 h-4 rounded border border-slate-300 dark:border-white/20"
                    style={{ backgroundColor: commonColor }}
                  />
                  <input
                    type="color"
                    value={commonColor}
                    onChange={(e) => onUpdate(ids, { color: e.target.value.toUpperCase() })}
                    className="sr-only"
                  />
                </span>
              </label>
            </div>
          )}
        </div>
      )}

      {/* Text Font Size (Only when selected object(s) support text) */}
      {allTextLike && (
        <div className="relative">
          <button
            type="button"
            onClick={() => togglePopover('font')}
            title="Text size"
            aria-label="Text size"
            className={btnCls(openPopover === 'font')}
          >
            <span className="flex flex-col items-center justify-center gap-[2px]">
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M5 6h14" />
                <path d="M12 6v13" />
                <path d="M9 19h6" />
              </svg>
              <span
                className="w-4 h-[3px] rounded-full"
                style={{ backgroundColor: commonColor }}
              />
            </span>
          </button>

          {openPopover === 'font' && (
            <div className={`${popoverSurfaceCls} ${popoverPosCls} left-0 py-1 w-24`}>
              {[11, 12, 13, 14, 16, 18, 20].map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => {
                    onUpdate(ids, { fontSize: sz });
                    setOpenPopover(null);
                  }}
                  className={`w-full px-3 py-1.5 text-left text-xs font-mono cursor-pointer ${
                    firstFontSize === sz
                      ? 'bg-[#2962FF]/20 text-[#2962FF] dark:text-[#6694FF] font-semibold'
                      : 'text-slate-700 dark:text-[#D1D4DC] hover:bg-slate-100 dark:hover:bg-white/[0.08]'
                  }`}
                >
                  {sz}px
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Line Width Button (— 1px) */}
      {!allPosition && !allTextLike && (
        <div className="relative">
          <button
            type="button"
            onClick={() => togglePopover('width')}
            title="Line thickness"
            aria-label="Line thickness"
            className={btnCls(openPopover === 'width')}
          >
            <span className="flex items-center gap-1.5 px-0.5 text-[12px] font-medium tabular-nums">
              <LinePreviewSvg width={commonWidth ?? first.lineWidth} style="solid" />
              <span>{commonWidth ? `${commonWidth}px` : '—'}</span>
            </span>
          </button>

          {openPopover === 'width' && (
            <div className={`${popoverSurfaceCls} ${popoverPosCls} left-0 py-1 w-28`}>
              {[1, 2, 3, 4].map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => {
                    onUpdate(ids, { lineWidth: w });
                    setOpenPopover(null);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-1.5 text-xs font-mono cursor-pointer ${
                    commonWidth === w
                      ? 'bg-[#2962FF]/20 text-[#2962FF] dark:text-[#6694FF] font-semibold'
                      : 'text-slate-700 dark:text-[#D1D4DC] hover:bg-slate-100 dark:hover:bg-white/[0.08]'
                  }`}
                >
                  <LinePreviewSvg width={w} style="solid" />
                  <span>{w}px</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Line Style Button (Solid / Dashed / Dotted) */}
      {!allNoLineStyle && (
        <div className="relative">
          <button
            type="button"
            onClick={() => togglePopover('style')}
            title="Line style"
            aria-label="Line style"
            className={btnCls(openPopover === 'style')}
          >
            <LinePreviewSvg width={1.5} style={commonStyle} />
          </button>

          {openPopover === 'style' && (
            <div className={`${popoverSurfaceCls} ${popoverPosCls} left-0 py-1 w-32`}>
              {(
                [
                  { id: 'solid', label: 'Solid' },
                  { id: 'dashed', label: 'Dashed' },
                  { id: 'dotted', label: 'Dotted' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onUpdate(ids, { lineStyle: opt.id as DrawingLineStyle });
                    setOpenPopover(null);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-xs cursor-pointer ${
                    commonStyle === opt.id
                      ? 'bg-[#2962FF]/20 text-[#2962FF] dark:text-[#6694FF] font-medium'
                      : 'text-slate-700 dark:text-[#D1D4DC] hover:bg-slate-100 dark:hover:bg-white/[0.08]'
                  }`}
                >
                  <LinePreviewSvg width={1.5} style={opt.id} />
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Settings (Hexagon-nut icon) */}
      {!isMulti && (
        <button
          type="button"
          onClick={() => {
            setOpenPopover(null);
            onOpenSettings(first.id);
          }}
          title="Settings"
          aria-label="Drawing settings"
          className={btnCls(false)}
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polygon points="12 3 19.8 7.5 19.8 16.5 12 21 4.2 16.5 4.2 7.5" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        </button>
      )}

      {/* Lock / Unlock */}
      <button
        type="button"
        onClick={() => {
          setOpenPopover(null);
          onUpdate(ids, { locked: !allLocked });
        }}
        title={allLocked ? 'Unlock' : 'Lock'}
        aria-label={allLocked ? 'Unlock' : 'Lock'}
        className={btnCls(allLocked)}
      >
        {allLocked ? (
          <Lock className="w-[16px] h-[16px]" strokeWidth={1.65} />
        ) : (
          <Unlock className="w-[16px] h-[16px]" strokeWidth={1.65} />
        )}
      </button>

      {/* Delete */}
      <button
        type="button"
        disabled={!hasUnlocked}
        onClick={() => {
          setOpenPopover(null);
          onDelete(ids);
        }}
        title={!hasUnlocked ? 'Unlock before deleting' : 'Remove (Del)'}
        aria-label="Remove drawing"
        className={`h-8 w-8 rounded-[6px] flex items-center justify-center transition-colors ${
          !hasUnlocked
            ? 'text-slate-300 dark:text-slate-700 cursor-not-allowed'
            : 'text-slate-600 dark:text-[#D1D4DC] hover:bg-slate-100 dark:hover:bg-white/[0.08] hover:text-[#F23645] cursor-pointer'
        }`}
      >
        <Trash2 className="w-[16px] h-[16px]" strokeWidth={1.65} />
      </button>

      {/* More (3 horizontal hollow dots •••) */}
      <div className="relative">
        <button
          type="button"
          onClick={() => togglePopover('more')}
          title="More"
          aria-label="More actions"
          className={btnCls(openPopover === 'more')}
        >
          <svg
            width="17"
            height="16"
            viewBox="0 0 24 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
          >
            <circle cx="5.5" cy="8" r="1.6" />
            <circle cx="12" cy="8" r="1.6" />
            <circle cx="18.5" cy="8" r="1.6" />
          </svg>
        </button>

        {openPopover === 'more' && (
          <div className={`${popoverSurfaceCls} ${popoverPosCls} right-0 py-1 w-40`}>
            <button
              type="button"
              onClick={() => {
                onClone(ids);
                setOpenPopover(null);
              }}
              className="w-full flex items-center justify-between px-3 py-1.5 text-xs text-slate-700 dark:text-[#D1D4DC] hover:bg-slate-100 dark:hover:bg-white/[0.08] cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Copy className="w-3.5 h-3.5" />
                <span>Clone</span>
              </span>
              <span className="text-[10px] text-slate-400 dark:text-[#787B86]">Ctrl+D</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onUpdate(ids, { hidden: true });
                setOpenPopover(null);
              }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-slate-700 dark:text-[#D1D4DC] hover:bg-slate-100 dark:hover:bg-white/[0.08] cursor-pointer"
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span>Hide</span>
            </button>
            {!isMulti && (
              <button
                type="button"
                onClick={() => {
                  setOpenPopover(null);
                  onOpenSettings(first.id);
                }}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-slate-700 dark:text-[#D1D4DC] hover:bg-slate-100 dark:hover:bg-white/[0.08] cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Settings...</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
