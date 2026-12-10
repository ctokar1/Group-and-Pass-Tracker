import React from 'react';
import {
  ClipboardList,
  ExternalLink,
  Hand,
  LayoutGrid,
  Map as MapIcon,
  Monitor,
  PanelRight,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Ticket,
  Timer,
  Volume2,
  X,
} from 'lucide-react';
import type { ClassroomTimerControls } from '../hooks/useClassroomTimer';
import type { SmartboardScreen } from '../lib/liveDisplaySync';
import type { SpotlightWinnerInfo } from './ProjectorOverlay';

interface SmartboardRemoteBarProps {
  smartboardConnected: boolean;
  presentationUrl: string;
  screen: SmartboardScreen;
  projectorLayout: 'grid' | 'floorplan';
  showChecklistSidebar: boolean;
  textScale: number;
  showNoiseMeter: boolean;
  fistOpen: boolean;
  spotlightWinner: SpotlightWinnerInfo | null;
  timer: ClassroomTimerControls;
  onSetSmartboardScreen: (screen: SmartboardScreen, layout?: 'grid' | 'floorplan') => void;
  onToggleChecklistSidebar: () => void;
  onRunRemoteSpotlight: () => void;
  onClearSpotlightWinner: () => void;
  onToggleFist: () => void;
  onToggleNoiseMeter: () => void;
  onAdjustTextScale: (delta: number) => void;
}

export const SmartboardRemoteBar: React.FC<SmartboardRemoteBarProps> = ({
  smartboardConnected,
  presentationUrl,
  screen,
  projectorLayout,
  showChecklistSidebar,
  textScale,
  showNoiseMeter,
  fistOpen,
  spotlightWinner,
  timer,
  onSetSmartboardScreen,
  onToggleChecklistSidebar,
  onRunRemoteSpotlight,
  onClearSpotlightWinner,
  onToggleFist,
  onToggleNoiseMeter,
  onAdjustTextScale,
}) => {
  const isGroupsGrid = screen === 'groups' && projectorLayout === 'grid';
  const isRoomMap = screen === 'groups' && projectorLayout === 'floorplan';
  const isPasses = screen === 'passes';
  const isChecklist = screen === 'checklist';
  const isTimer = screen === 'timer';

  return (
    <section
      aria-label="Smartboard Live Remote Controls"
      className="no-print bg-slate-900 border-b border-slate-800"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
        {/* Status + Link */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-2 text-xs font-bold">
            <span
              aria-hidden="true"
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                smartboardConnected ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            <Monitor className="w-4 h-4 text-amber-300 shrink-0" />
            <span className="text-white whitespace-nowrap">
              {smartboardConnected ? 'Smartboard Live' : 'Smartboard Screen'}
            </span>
          </div>

          {!smartboardConnected && (
            <a
              href={presentationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[36px] px-3 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-bold text-xs rounded-xl flex items-center gap-1.5 whitespace-nowrap transition-colors"
              title="Open full-screen Smartboard Presentation in a new tab or window"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              Open Smartboard Tab
            </a>
          )}
        </div>

        {/* Smartboard Screen Switcher */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-xl">
          <button
            type="button"
            onClick={() => onSetSmartboardScreen('groups', 'grid')}
            className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              isGroupsGrid
                ? 'bg-amber-400 text-black'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
            Groups
          </button>
          <button
            type="button"
            onClick={() => onSetSmartboardScreen('groups', 'floorplan')}
            className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              isRoomMap
                ? 'bg-amber-400 text-black'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            <MapIcon className="w-3.5 h-3.5 shrink-0" />
            Room Map
          </button>
          <button
            type="button"
            onClick={() => onSetSmartboardScreen('passes')}
            className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              isPasses
                ? 'bg-amber-400 text-black'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Ticket className="w-3.5 h-3.5 shrink-0" />
            Bathroom Passes
          </button>
          <button
            type="button"
            onClick={() => onSetSmartboardScreen('checklist')}
            className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              isChecklist
                ? 'bg-amber-400 text-black'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5 shrink-0" />
            Checklist
          </button>
          <button
            type="button"
            onClick={() => onSetSmartboardScreen('timer')}
            className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              isTimer
                ? 'bg-amber-400 text-black'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Timer className="w-3.5 h-3.5 shrink-0" />
            Big Timer
          </button>
        </div>

        {/* Live Classroom Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Spotlight Remote */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onRunRemoteSpotlight}
              className="min-h-[36px] px-3 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              title="Pick a random student live on the Smartboard"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Spotlight</span>
            </button>
            {spotlightWinner && (
              <button
                type="button"
                onClick={onClearSpotlightWinner}
                className="min-h-[36px] px-2.5 py-1 bg-amber-400 hover:bg-amber-300 text-black rounded-xl text-xs font-extrabold flex items-center gap-1 cursor-pointer max-w-[160px]"
                title={`Clear Spotlight winner (${spotlightWinner.studentName})`}
              >
                <span className="truncate">{spotlightWinner.studentName}</span>
                <X className="w-3.5 h-3.5 shrink-0" />
              </button>
            )}
          </div>

          {/* Timer Mini Remote */}
          <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-xl px-2 py-1">
            <span className="font-mono-tabular font-bold text-xs text-amber-300 px-1.5">
              {timer.formattedClock}
            </span>
            <button
              type="button"
              onClick={() => {
                if (!timer.showInlineTimer) {
                  timer.setShowInlineTimer(true);
                }
                timer.startPauseTimer();
              }}
              className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 flex items-center justify-center cursor-pointer"
              title={timer.timerRunning ? 'Pause Smartboard timer' : 'Start Smartboard timer'}
              aria-label={timer.timerRunning ? 'Pause Smartboard timer' : 'Start Smartboard timer'}
            >
              {timer.timerRunning ? (
                <Pause className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => timer.adjustSeconds(60)}
              className="px-2 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[11px] cursor-pointer"
              title="Add 1 minute to timer"
            >
              +1m
            </button>
            <button
              type="button"
              onClick={timer.resetTimer}
              className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
              title="Reset timer"
              aria-label="Reset timer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Side-by-Side Checklist + Fist-to-5 & Noise Meter */}
          <button
            type="button"
            onClick={onToggleChecklistSidebar}
            aria-pressed={showChecklistSidebar}
            className={`min-h-[36px] px-2.5 py-1 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
              showChecklistSidebar
                ? 'bg-amber-400 text-black border-amber-300'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
            }`}
            title="Show or hide the student checklist beside Groups and Bathroom Passes on the Smartboard"
          >
            <PanelRight className="w-3.5 h-3.5 shrink-0" />
            + Checklist
          </button>

          <button
            type="button"
            onClick={onToggleFist}
            className={`min-h-[36px] px-2.5 py-1 rounded-xl border text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              fistOpen
                ? 'bg-amber-400 text-black border-amber-300'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
            }`}
            title="Toggle Fist-to-Five prompt on Smartboard"
          >
            <Hand className="w-3.5 h-3.5 shrink-0" />
            Fist-to-5
          </button>

          <button
            type="button"
            onClick={onToggleNoiseMeter}
            className={`min-h-[36px] px-2.5 py-1 rounded-xl border text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              showNoiseMeter
                ? 'bg-emerald-500 text-black border-emerald-400'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
            }`}
            title="Toggle Noise Meter on Smartboard"
          >
            <Volume2 className="w-3.5 h-3.5 shrink-0" />
            Noise
          </button>

          {/* Text Scale */}
          <div className="flex items-center bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => onAdjustTextScale(-1)}
              disabled={textScale <= 1}
              className="min-h-[36px] px-2.5 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-35 text-xs font-bold cursor-pointer"
              aria-label="Decrease Smartboard text size"
            >
              A-
            </button>
            <button
              type="button"
              onClick={() => onAdjustTextScale(1)}
              disabled={textScale >= 5}
              className="min-h-[36px] px-2.5 border-l border-slate-800 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-35 text-xs font-bold cursor-pointer"
              aria-label="Increase Smartboard text size"
            >
              A+
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
