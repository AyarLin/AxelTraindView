import {
  ChevronDown,
  Pause,
  Play,
  Scissors,
  SkipBack,
  StepForward,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ChartTimezone } from '../types/settings';
import { formatUtcTime } from '../utils/formatters';

export type ReplayMode = 'off' | 'picking' | 'active';
export type ReplaySpeed = 0.5 | 1 | 2 | 5 | 10;

const REPLAY_SPEEDS: ReplaySpeed[] = [0.5, 1, 2, 5, 10];

interface BarReplayControlsProps {
  mode: ReplayMode;
  isPlaying: boolean;
  speed: ReplaySpeed;
  currentIndex: number;
  totalBars: number;
  currentBarTime: number | null;
  timezone: ChartTimezone;
  onStartPicking: () => void;
  onCancelPicking: () => void;
  onTogglePlay: () => void;
  onStepBackward: () => void;
  onStepForward: () => void;
  onChangeSpeed: (speed: ReplaySpeed) => void;
  onExitReplay: () => void;
}

export function BarReplayControls({
  mode,
  isPlaying,
  speed,
  currentIndex,
  totalBars,
  currentBarTime,
  timezone,
  onStartPicking,
  onCancelPicking,
  onTogglePlay,
  onStepBackward,
  onStepForward,
  onChangeSpeed,
  onExitReplay,
}: BarReplayControlsProps) {
  const [speedOpen, setSpeedOpen] = useState(false);
  const speedRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!speedOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (speedRef.current && !speedRef.current.contains(e.target as Node)) {
        setSpeedOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [speedOpen]);

  if (mode === 'off') return null;

  if (mode === 'picking') {
    return (
      <div
        role="region"
        aria-label="Select bar replay start point"
        className="absolute bottom-11 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 px-3.5 py-2 rounded-lg bg-white/95 dark:bg-[#131722]/95 border border-slate-200 dark:border-[#2A3346] shadow-2xl backdrop-blur-xs select-none"
      >
        <div className="flex items-center gap-2 text-xs font-medium text-slate-800 dark:text-[#E6ECF5] whitespace-nowrap">
          <Scissors className="w-3.5 h-3.5 text-[#2962FF] shrink-0" />
          <span>Click any bar on the chart to start Bar Replay</span>
        </div>
        <button
          type="button"
          onClick={onCancelPicking}
          className="px-2.5 py-1 rounded text-xs font-medium text-slate-600 dark:text-[#CBD5E1] hover:text-slate-900 dark:hover:text-white bg-slate-100 hover:bg-slate-200 dark:bg-[#1E2534] dark:hover:bg-[#2A3346] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Cancel
        </button>
      </div>
    );
  }

  const canStepBack = currentIndex > 0;
  const canStepForward = currentIndex < totalBars - 1;

  return (
    <div
      role="region"
      aria-label="Bar replay controls"
      className="absolute bottom-11 left-1/2 -translate-x-1/2 z-30 max-w-[95%] flex items-center gap-1 px-2 py-1.5 rounded-lg bg-white/95 dark:bg-[#131722]/95 border border-slate-200 dark:border-[#2A3346] shadow-2xl backdrop-blur-xs select-none"
    >
      {/* Jump to another bar */}
      <button
        type="button"
        onClick={onStartPicking}
        title="Jump to bar"
        aria-label="Jump to bar"
        className="h-7 px-2 flex items-center gap-1.5 rounded text-xs font-medium text-slate-600 dark:text-[#CBD5E1] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1E2534] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Scissors className="w-3.5 h-3.5 text-[#2962FF]" />
        <span className="hidden sm:inline">Jump to</span>
      </button>

      <div className="h-4 w-px bg-slate-200 dark:bg-[#242C3D] mx-0.5 shrink-0" />

      {/* Step backward */}
      <button
        type="button"
        onClick={onStepBackward}
        disabled={!canStepBack}
        title="Step backward 1 bar (Shift+Left)"
        aria-label="Step backward"
        className={`h-7 w-7 flex items-center justify-center rounded transition-colors shrink-0 ${
          canStepBack
            ? 'text-slate-700 dark:text-[#CBD5E1] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1E2534] cursor-pointer'
            : 'text-slate-300 dark:text-[#434651] cursor-not-allowed'
        }`}
      >
        <SkipBack className="w-3.5 h-3.5" />
      </button>

      {/* Play / Pause */}
      <button
        type="button"
        onClick={onTogglePlay}
        disabled={!canStepForward && !isPlaying}
        title={isPlaying ? 'Pause replay (Space)' : 'Play replay (Space)'}
        aria-label={isPlaying ? 'Pause replay' : 'Play replay'}
        className={`h-7 w-8 flex items-center justify-center rounded transition-colors shrink-0 ${
          isPlaying
            ? 'bg-[#2962FF] text-white hover:bg-[#1E53E5] cursor-pointer'
            : canStepForward
            ? 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-[#2962FF] dark:hover:bg-[#1E53E5] cursor-pointer'
            : 'bg-slate-200 text-slate-400 dark:bg-[#1E2534] dark:text-[#434651] cursor-not-allowed'
        }`}
      >
        {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
      </button>

      {/* Step forward */}
      <button
        type="button"
        onClick={onStepForward}
        disabled={!canStepForward}
        title="Step forward 1 bar (Shift+Right)"
        aria-label="Step forward"
        className={`h-7 w-7 flex items-center justify-center rounded transition-colors shrink-0 ${
          canStepForward
            ? 'text-slate-700 dark:text-[#CBD5E1] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1E2534] cursor-pointer'
            : 'text-slate-300 dark:text-[#434651] cursor-not-allowed'
        }`}
      >
        <StepForward className="w-3.5 h-3.5" />
      </button>

      {/* Speed Selector */}
      <div ref={speedRef} className="relative shrink-0">
        <button
          type="button"
          onClick={() => setSpeedOpen((v) => !v)}
          title="Replay speed"
          aria-haspopup="menu"
          aria-expanded={speedOpen}
          className="h-7 px-2 flex items-center gap-1 rounded text-xs font-mono font-medium tabular-nums text-slate-700 dark:text-[#CBD5E1] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1E2534] transition-colors whitespace-nowrap cursor-pointer"
        >
          <span>{speed}x</span>
          <ChevronDown className="w-3 h-3 text-slate-400" />
        </button>

        {speedOpen && (
          <div
            role="menu"
            aria-label="Replay speed options"
            className="absolute bottom-full left-0 mb-1.5 w-24 py-1 rounded-md bg-white dark:bg-[#161B26] border border-slate-200 dark:border-[#2A2E39] shadow-2xl z-50"
          >
            {REPLAY_SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                role="menuitemradio"
                aria-checked={s === speed}
                onClick={() => {
                  onChangeSpeed(s);
                  setSpeedOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-1 text-xs font-mono tabular-nums text-left cursor-pointer transition-colors ${
                  s === speed
                    ? 'bg-[#2962FF]/12 text-[#2962FF] dark:bg-[#2962FF]/20 dark:text-[#759DFF] font-semibold'
                    : 'text-slate-700 dark:text-[#CBD5E1] hover:bg-slate-100 dark:hover:bg-[#1E222D]'
                }`}
              >
                <span>{s}x</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Bar Time & Counter */}
      {currentBarTime !== null && (
        <>
          <div className="hidden md:block h-4 w-px bg-slate-200 dark:bg-[#242C3D] mx-0.5 shrink-0" />
          <div className="hidden md:flex items-center gap-1.5 px-1.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#8693A6] whitespace-nowrap">
            <span>{formatUtcTime(currentBarTime, timezone)}</span>
            <span aria-hidden="true">·</span>
            <span>
              {currentIndex + 1}/{totalBars}
            </span>
          </div>
        </>
      )}

      <div className="h-4 w-px bg-slate-200 dark:bg-[#242C3D] mx-0.5 shrink-0" />

      {/* Exit Replay */}
      <button
        type="button"
        onClick={onExitReplay}
        title="Exit Bar Replay"
        aria-label="Exit Bar Replay"
        className="h-7 px-2 flex items-center gap-1 rounded text-xs font-medium text-slate-600 dark:text-[#CBD5E1] hover:text-[#F23645] hover:bg-[#F23645]/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Exit</span>
      </button>
    </div>
  );
}
