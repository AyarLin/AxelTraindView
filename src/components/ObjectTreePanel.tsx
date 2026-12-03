import {
  Copy,
  Eye,
  EyeOff,
  Layers,
  Lock,
  Search,
  SlidersHorizontal,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { DRAWING_TOOL_LABELS, type DrawingItem } from '../types/drawings';
import type { InstrumentSpec } from '../types/forex';
import { formatTimeframeBadge } from '../utils/drawingUtils';

interface ObjectTreePanelProps {
  open: boolean;
  onClose: () => void;
  drawings: DrawingItem[];
  selectedIds: string[];
  spec: InstrumentSpec;
  onSelect: (id: string, additive?: boolean) => void;
  onUpdate: (id: string, patch: Partial<DrawingItem>) => void;
  onClone: (id: string) => void;
  onDelete: (id: string) => void;
  onOpenSettings: (id: string) => void;
  onClearAll: () => void;
}

export function ObjectTreePanel({
  open,
  onClose,
  drawings,
  selectedIds,
  spec,
  onSelect,
  onUpdate,
  onClone,
  onDelete,
  onOpenSettings,
  onClearAll,
}: ObjectTreePanelProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const reversed = [...drawings].reverse();
    if (!q) return reversed;
    return reversed.filter((d) => {
      const label = (d.name || DRAWING_TOOL_LABELS[d.type]).toLowerCase();
      const text = (d.text || '').toLowerCase();
      return label.includes(q) || text.includes(q);
    });
  }, [drawings, query]);

  if (!open) return null;

  return (
    <aside
      aria-label="Object Tree"
      className="w-64 shrink-0 flex flex-col bg-white dark:bg-[#0D1119] border-r border-slate-200 dark:border-[#1E2634] select-none z-20"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-slate-200 dark:border-[#1E2634]">
        <div className="flex items-center gap-2">
          <Layers className="w-3.5 h-3.5 text-[#2962FF]" />
          <span className="text-xs font-semibold text-slate-900 dark:text-[#E6ECF5]">
            Object Tree
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-[#8693A6] tabular-nums">
            {drawings.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close object tree"
          className="p-1 rounded text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Search */}
      <div className="p-2 border-b border-slate-200 dark:border-[#1E2634]">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${spec.symbol} drawings...`}
            className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#1E2634] text-slate-900 dark:text-[#E6ECF5] placeholder:text-slate-400 dark:placeholder:text-[#64748B] focus:outline-none focus:border-[#2962FF]"
          />
        </div>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-[#171E2B]">
        {filtered.length === 0 ? (
          <div className="p-6 text-center space-y-1.5">
            <div className="text-xs font-medium text-slate-600 dark:text-[#9AA5B8]">
              {drawings.length === 0 ? 'No drawings on this pair' : 'No matching objects'}
            </div>
            <p className="text-[11px] text-slate-400 dark:text-[#64748B] leading-relaxed">
              {drawings.length === 0
                ? `Draw lines, zones, Fibs, or positions on ${spec.symbol}. Drawings automatically sync across timeframes.`
                : 'Try clearing the search filter.'}
            </p>
          </div>
        ) : (
          filtered.map((d) => {
            const isSelected = selectedIds.includes(d.id);
            const title = d.name || d.text || DRAWING_TOOL_LABELS[d.type];
            const firstPrice = d.points[0]?.price;
            const tfBadge = formatTimeframeBadge(d.visibleTimeframes);
            return (
              <div
                key={d.id}
                onClick={(e) => onSelect(d.id, e.ctrlKey || e.metaKey)}
                onDoubleClick={() => onOpenSettings(d.id)}
                className={`group flex items-center justify-between gap-2 px-3 py-2 cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-[#2962FF]/10 dark:bg-[#2962FF]/15'
                    : 'hover:bg-slate-50 dark:hover:bg-[#141A26]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0 border border-black/10 dark:border-white/15"
                    style={{ backgroundColor: d.color }}
                  />
                  <div className="min-w-0">
                    <div
                      className={`text-xs font-medium truncate ${
                        d.hidden
                          ? 'text-slate-400 dark:text-[#64748B] line-through'
                          : isSelected
                          ? 'text-[#2962FF] dark:text-[#6694FF]'
                          : 'text-slate-800 dark:text-[#E6ECF5]'
                      }`}
                    >
                      {title}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 dark:text-[#8693A6] truncate tabular-nums">
                      {firstPrice !== undefined ? firstPrice.toFixed(spec.decimals) : ''} · {tfBadge}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-0.5 shrink-0 opacity-80 group-hover:opacity-100">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenSettings(d.id);
                    }}
                    title="Settings"
                    className="p-1 rounded text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdate(d.id, { locked: !d.locked });
                    }}
                    title={d.locked ? 'Unlock' : 'Lock'}
                    className={`p-1 rounded cursor-pointer ${
                      d.locked
                        ? 'text-[#2962FF]'
                        : 'text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {d.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdate(d.id, { hidden: !d.hidden });
                    }}
                    title={d.hidden ? 'Show' : 'Hide'}
                    className={`p-1 rounded cursor-pointer ${
                      d.hidden
                        ? 'text-amber-500'
                        : 'text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {d.hidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onClone(d.id);
                    }}
                    title="Duplicate"
                    className="p-1 rounded text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!d.locked) onDelete(d.id);
                    }}
                    disabled={Boolean(d.locked)}
                    title={d.locked ? 'Unlock to delete' : 'Delete'}
                    className={`p-1 rounded ${
                      d.locked
                        ? 'text-slate-300 dark:text-slate-700 cursor-not-allowed'
                        : 'text-slate-400 hover:text-[#F23645] cursor-pointer'
                    }`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer */}
      {drawings.length > 0 && (
        <div className="px-3 py-2 border-t border-slate-200 dark:border-[#1E2634] flex items-center justify-between text-[11px]">
          <span className="text-slate-500 dark:text-[#8693A6]">{spec.symbol} · Synced</span>
          <button
            type="button"
            onClick={onClearAll}
            className="text-[#F23645] hover:underline font-medium cursor-pointer"
          >
            Remove unlocked
          </button>
        </div>
      )}
    </aside>
  );
}
