import { Copy, Lock, Settings2, Trash2, Unlock } from 'lucide-react';
import {
  DRAWING_TOOL_LABELS,
  type DrawingItem,
  type DrawingLineStyle,
} from '../types/drawings';

interface SelectedDrawingBarProps {
  item: DrawingItem | null;
  onUpdate: (id: string, patch: Partial<DrawingItem>) => void;
  onOpenSettings: (id: string) => void;
  onClone: (id: string) => void;
  onDelete: (id: string) => void;
}

const QUICK_COLORS = ['#E6ECF5', '#2962FF', '#089981', '#F23645', '#F59E0B'];

export function SelectedDrawingBar({
  item,
  onUpdate,
  onOpenSettings,
  onClone,
  onDelete,
}: SelectedDrawingBarProps) {
  if (!item) return null;

  const isPosition = item.type === 'long' || item.type === 'short';
  const lineStyle = item.lineStyle ?? 'solid';

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      className="absolute bottom-9 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white/95 dark:bg-[#161B26]/95 border border-slate-200 dark:border-[#262E3D] shadow-xl backdrop-blur-xs select-none"
    >
      <span className="text-[11px] font-medium text-slate-600 dark:text-[#9AA5B8] pr-1.5 border-r border-slate-200 dark:border-[#262E3D] whitespace-nowrap">
        {item.name || DRAWING_TOOL_LABELS[item.type]}
      </span>

      {!isPosition && (
        <div className="flex items-center gap-1 pr-1.5 border-r border-slate-200 dark:border-[#262E3D]">
          {QUICK_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onUpdate(item.id, { color: c })}
              style={{ backgroundColor: c }}
              title={`Color ${c}`}
              className={`w-4 h-4 rounded-full border cursor-pointer ${
                item.color.toUpperCase() === c
                  ? 'ring-2 ring-[#2962FF] border-white dark:border-[#0B0E14]'
                  : 'border-slate-300 dark:border-slate-600'
              }`}
            />
          ))}
        </div>
      )}

      {!isPosition && item.type !== 'text' && (
        <div className="flex items-center gap-0.5 pr-1.5 border-r border-slate-200 dark:border-[#262E3D]">
          {[1, 2, 3].map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => onUpdate(item.id, { lineWidth: w })}
              className={`px-1.5 py-0.5 rounded text-[11px] font-mono cursor-pointer ${
                item.lineWidth === w
                  ? 'bg-[#2962FF] text-white'
                  : 'text-slate-600 dark:text-[#CBD5E1] hover:bg-slate-100 dark:hover:bg-[#1E2634]'
              }`}
            >
              {w}px
            </button>
          ))}
        </div>
      )}

      {!isPosition && item.type !== 'text' && item.type !== 'brush' && (
        <div className="hidden sm:flex items-center gap-0.5 pr-1.5 border-r border-slate-200 dark:border-[#262E3D]">
          {(['solid', 'dashed', 'dotted'] as DrawingLineStyle[]).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => onUpdate(item.id, { lineStyle: st })}
              title={`${st} line`}
              className={`px-1.5 py-0.5 rounded text-[11px] capitalize cursor-pointer ${
                lineStyle === st
                  ? 'bg-[#2962FF]/20 text-[#2962FF] dark:text-[#6694FF] font-medium'
                  : 'text-slate-500 dark:text-[#8693A6] hover:bg-slate-100 dark:hover:bg-[#1E2634]'
              }`}
            >
              {st === 'solid' ? '—' : st === 'dashed' ? '- -' : '···'}
            </button>
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={() => onOpenSettings(item.id)}
        title="Drawing Properties (Double-click object)"
        className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-100 dark:hover:bg-[#1E2634] cursor-pointer whitespace-nowrap"
      >
        <Settings2 className="w-3.5 h-3.5" />
        <span className="hidden md:inline">Settings</span>
      </button>

      <button
        type="button"
        onClick={() => onClone(item.id)}
        title="Duplicate (Ctrl+D or Alt+Drag)"
        className="p-1 rounded text-slate-600 dark:text-[#CBD5E1] hover:bg-slate-100 dark:hover:bg-[#1E2634] cursor-pointer"
      >
        <Copy className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={() => onUpdate(item.id, { locked: !item.locked })}
        title={item.locked ? 'Unlock' : 'Lock'}
        className={`p-1 rounded cursor-pointer ${
          item.locked
            ? 'text-[#2962FF] bg-[#2962FF]/15'
            : 'text-slate-600 dark:text-[#CBD5E1] hover:bg-slate-100 dark:hover:bg-[#1E2634]'
        }`}
      >
        {item.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
      </button>

      <button
        type="button"
        disabled={Boolean(item.locked)}
        onClick={() => onDelete(item.id)}
        title={item.locked ? 'Unlock before deleting' : 'Delete (Del)'}
        className={`p-1 rounded ${
          item.locked
            ? 'text-slate-300 dark:text-slate-700 cursor-not-allowed'
            : 'text-[#F23645] hover:bg-[#F23645]/12 cursor-pointer'
        }`}
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
