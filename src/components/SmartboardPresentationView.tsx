import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ClipboardList,
  ExternalLink,
  LayoutGrid,
  Maximize,
  Minimize,
  PanelRight,
  Ticket,
  Timer,
} from 'lucide-react';
import type {
  ClassSectionDoc,
  FloorPlanLayout,
  PassDestination,
  PassStoplightStatus,
  StudentDoc,
} from '../types/classroom';
import type { DeadZoneStatus } from '../lib/bellSchedule';
import type { ClassroomTimerControls } from '../hooks/useClassroomTimer';
import type { SmartboardScreen } from '../lib/liveDisplaySync';
import { ProjectorOverlay, type SpotlightWinnerInfo } from './ProjectorOverlay';
import { FullScreenPassDisplay } from './FullScreenPassDisplay';
import { PopoutTimerDisplay } from './PopoutTimerDisplay';
import { ChecklistDisplay } from './ChecklistDisplay';

interface SmartboardPresentationViewProps {
  screen: SmartboardScreen;
  onChangeScreen: (screen: SmartboardScreen) => void;
  showChecklistSidebar: boolean;
  onChangeChecklistSidebar: (open: boolean) => void;
  onToggleChecklistItem: (itemId: string) => void;
  onResetChecklistChecks: () => void;
  controllerConnected: boolean;
  controllerUrl: string;
  fullAppUrl: string;
  section: ClassSectionDoc | undefined;
  students: StudentDoc[];
  spotlightWinner: SpotlightWinnerInfo | null;
  spotlightTrigger: number;
  timerToggleTrigger: number;
  fistToFiveTrigger: number;
  timerSoundEnabled: boolean;
  timer: ClassroomTimerControls;
  projectorLayout: 'grid' | 'floorplan';
  onChangeProjectorLayout: (layout: 'grid' | 'floorplan') => void;
  textScale: number;
  onChangeTextScale: (scale: number) => void;
  showNoiseMeter: boolean;
  onChangeNoiseMeter: (open: boolean) => void;
  showAbsentPanel: boolean;
  onChangeAbsentPanel: (open: boolean) => void;
  fistOpen: boolean;
  onChangeFistOpen: (open: boolean) => void;
  maxPasses: number;
  maxConcurrentPasses: number;
  warnPassAlertMinutes: number;
  longPassAlertMinutes: number;
  exemptDestinations: PassDestination[];
  deadZone: DeadZoneStatus;
  onSpotlightWinner: (winner: SpotlightWinnerInfo | null) => void;
  onUpdateSpotlightDeck: (patch: {
    spotlightCalledIds?: string[];
    spotlightDeckMode?: boolean;
  }) => Promise<void>;
  onNotifyError: (msg: string) => void;
  onOpenGroupRules: () => void;
  onOpenSettings: () => void;
  onOpenShortcuts: () => void;
  onReshuffle: () => void;
  onRotateRoles: () => void;
  onClearRoles: () => void;
  onRemoveStudentRole: (groupId: string, studentId: string) => void;
  onToggleLockStudent: (groupId: string, studentId: string) => void;
  onAdjustGroupPoints: (groupId: string, delta: number) => void;
  onSaveFloorPlan: (layout: FloorPlanLayout) => Promise<void>;
  onMoveStudent: (studentId: string, fromGroupId: string, toGroupId: string) => void;
  onOpenQuickMove: (studentId: string, groupId: string) => void;
  onRemoveAbsentFromGroups: (student: StudentDoc) => Promise<void>;
  onRestorePresentStudent: (student: StudentDoc) => Promise<void>;
  onUpdatePassStoplight: (status: PassStoplightStatus) => Promise<void>;
  onUpdateMaxConcurrentPasses: (nextMax: number) => Promise<void>;
  onIssuePass: (student: StudentDoc, destination: PassDestination) => Promise<void>;
  onReturnStudent: (student: StudentDoc) => Promise<void>;
  onAddToQueue: (studentId: string) => Promise<void>;
  onRemoveFromQueue: (studentId: string) => Promise<void>;
  onMoveQueueUp: (studentId: string) => Promise<void>;
}

export const SmartboardPresentationView: React.FC<SmartboardPresentationViewProps> = ({
  screen,
  onChangeScreen,
  showChecklistSidebar,
  onChangeChecklistSidebar,
  onToggleChecklistItem,
  onResetChecklistChecks,
  controllerConnected,
  controllerUrl,
  fullAppUrl,
  section,
  students,
  spotlightWinner,
  spotlightTrigger,
  timerToggleTrigger,
  fistToFiveTrigger,
  timerSoundEnabled,
  timer,
  projectorLayout,
  onChangeProjectorLayout,
  textScale,
  onChangeTextScale,
  showNoiseMeter,
  onChangeNoiseMeter,
  showAbsentPanel,
  onChangeAbsentPanel,
  fistOpen,
  onChangeFistOpen,
  maxPasses,
  maxConcurrentPasses,
  warnPassAlertMinutes,
  longPassAlertMinutes,
  exemptDestinations,
  deadZone,
  onSpotlightWinner,
  onUpdateSpotlightDeck,
  onNotifyError,
  onOpenGroupRules,
  onOpenSettings,
  onOpenShortcuts,
  onReshuffle,
  onRotateRoles,
  onClearRoles,
  onRemoveStudentRole,
  onToggleLockStudent,
  onAdjustGroupPoints,
  onSaveFloorPlan,
  onMoveStudent,
  onOpenQuickMove,
  onRemoveAbsentFromGroups,
  onRestorePresentStudent,
  onUpdatePassStoplight,
  onUpdateMaxConcurrentPasses,
  onIssuePass,
  onReturnStudent,
  onAddToQueue,
  onRemoveFromQueue,
  onMoveQueueUp,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const handleToggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        const target = rootRef.current || document.documentElement;
        if (target.requestFullscreen) {
          await target.requestFullscreen();
        }
      }
    } catch {
      // ignore if fullscreen API blocked inside preview frame
    }
  };

  const screenTabs: Array<{ id: SmartboardScreen; label: string; icon: React.ReactNode }> = [
    { id: 'groups', label: 'Color Groups', icon: <LayoutGrid className="w-4 h-4 shrink-0" /> },
    { id: 'passes', label: 'Bathroom Passes', icon: <Ticket className="w-4 h-4 shrink-0" /> },
    { id: 'checklist', label: 'Daily Checklist', icon: <ClipboardList className="w-4 h-4 shrink-0" /> },
    { id: 'timer', label: 'Activity Timer', icon: <Timer className="w-4 h-4 shrink-0" /> },
  ];
  const supportsSidebarChecklist = screen === 'groups' || screen === 'passes';

  return (
    <div
      ref={rootRef}
      className="h-screen w-screen bg-slate-950 text-slate-100 flex flex-col overflow-hidden"
    >
      {/* Smartboard Presentation Stage Top Bar */}
      <header className="no-print bg-slate-900 border-b border-slate-800 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-amber-400 text-black font-black text-base flex items-center justify-center shrink-0 select-none">
            🐾
          </div>
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h1 className="font-extrabold text-base sm:text-lg text-white tracking-tight whitespace-nowrap">
              {section?.name || 'Smartboard Display'}
            </h1>
            <span className="hidden sm:inline text-xs font-semibold text-amber-300 whitespace-nowrap">
              {controllerConnected ? 'Controller Linked' : 'Remote Sync Ready'}
            </span>
          </div>
        </div>

        {/* Mode Switcher */}
        <nav
          aria-label="Smartboard screens"
          className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-xl"
        >
          {screenTabs.map((tab) => {
            const active = screen === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeScreen(tab.id)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-amber-400 text-black'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {supportsSidebarChecklist && (
            <button
              type="button"
              onClick={() => onChangeChecklistSidebar(!showChecklistSidebar)}
              aria-pressed={showChecklistSidebar}
              className={`min-h-[38px] px-3 py-1.5 font-bold text-xs rounded-xl border flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                showChecklistSidebar
                  ? 'bg-amber-400 text-black border-amber-300'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700'
              }`}
              title="Toggle Daily Checklist side-by-side beside Groups or Bathroom Passes"
            >
              <PanelRight className="w-4 h-4 shrink-0" />
              <span>{showChecklistSidebar ? 'Checklist On' : 'Show Checklist'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            className="min-h-[38px] px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            title={isFullscreen ? 'Exit Browser Fullscreen' : 'Enter Browser Fullscreen'}
          >
            {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            <span className="hidden md:inline">
              {isFullscreen ? 'Windowed' : 'Fullscreen'}
            </span>
          </button>

          <a
            href={controllerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[38px] px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-black font-extrabold text-xs rounded-xl flex items-center gap-1.5 whitespace-nowrap transition-colors"
            title="Open Teacher Controller in a separate browser tab for your computer"
          >
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            <span>Open Controller</span>
          </a>

          <a
            href={fullAppUrl}
            className="min-h-[38px] px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl flex items-center gap-1.5 whitespace-nowrap"
            title="Return to standard workspace"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Full App</span>
          </a>
        </div>
      </header>

      {/* Active Presentation Surface */}
      <main className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          {screen === 'groups' && (
            <ProjectorOverlay
              open
              embedded
              section={section}
              students={students}
              spotlightWinner={spotlightWinner}
              spotlightTrigger={spotlightTrigger}
              timerToggleTrigger={timerToggleTrigger}
              fistToFiveTrigger={fistToFiveTrigger}
              timerSoundEnabled={timerSoundEnabled}
              timer={timer}
              controlledLayout={projectorLayout}
              onChangeLayout={onChangeProjectorLayout}
              controlledTextScale={textScale}
              onChangeTextScale={onChangeTextScale}
              controlledNoiseMeter={showNoiseMeter}
              onChangeNoiseMeter={onChangeNoiseMeter}
              controlledAbsentPanel={showAbsentPanel}
              onChangeAbsentPanel={onChangeAbsentPanel}
              controlledFistOpen={fistOpen}
              onChangeFistOpen={onChangeFistOpen}
              onOpenPopoutTimer={() => onChangeScreen('timer')}
              onSpotlightWinner={onSpotlightWinner}
              onUpdateSpotlightDeck={onUpdateSpotlightDeck}
              onNotifyError={onNotifyError}
              onOpenGroupRules={onOpenGroupRules}
              onOpenSettings={onOpenSettings}
              onOpenShortcuts={onOpenShortcuts}
              onReshuffle={onReshuffle}
              onRotateRoles={onRotateRoles}
              onClearRoles={onClearRoles}
              onRemoveStudentRole={onRemoveStudentRole}
              onToggleLockStudent={onToggleLockStudent}
              onAdjustGroupPoints={onAdjustGroupPoints}
              onSaveFloorPlan={onSaveFloorPlan}
              onMoveStudent={onMoveStudent}
              onOpenQuickMove={onOpenQuickMove}
              onRemoveAbsentFromGroups={onRemoveAbsentFromGroups}
              onRestorePresentStudent={onRestorePresentStudent}
            />
          )}

          {screen === 'passes' && (
            <FullScreenPassDisplay
              open
              embedded
              section={section}
              students={students}
              maxPasses={maxPasses}
              maxConcurrentPasses={maxConcurrentPasses}
              warnPassAlertMinutes={warnPassAlertMinutes}
              longPassAlertMinutes={longPassAlertMinutes}
              exemptDestinations={exemptDestinations}
              deadZone={deadZone}
              onUpdatePassStoplight={onUpdatePassStoplight}
              onUpdateMaxConcurrentPasses={onUpdateMaxConcurrentPasses}
              onIssuePass={onIssuePass}
              onReturnStudent={onReturnStudent}
              onAddToQueue={onAddToQueue}
              onRemoveFromQueue={onRemoveFromQueue}
              onMoveQueueUp={onMoveQueueUp}
            />
          )}

          {screen === 'checklist' && (
            <ChecklistDisplay
              mode="fullscreen"
              embedded
              section={section}
              textScale={textScale}
              onChangeTextScale={onChangeTextScale}
              onToggleItem={onToggleChecklistItem}
              onResetChecks={onResetChecklistChecks}
            />
          )}

          {screen === 'timer' && (
            <PopoutTimerDisplay
              embedded
              timer={timer}
              sectionName={section?.name}
              timerSoundEnabled={timerSoundEnabled}
              onOpenSettings={onOpenSettings}
            />
          )}
        </div>

        {showChecklistSidebar && supportsSidebarChecklist && (
          <ChecklistDisplay
            mode="sidebar"
            section={section}
            onToggleItem={onToggleChecklistItem}
            onExpandFullScreen={() => {
              onChangeChecklistSidebar(false);
              onChangeScreen('checklist');
            }}
            onClose={() => onChangeChecklistSidebar(false)}
          />
        )}
      </main>
    </div>
  );
};
