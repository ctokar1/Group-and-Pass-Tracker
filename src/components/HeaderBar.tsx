import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Cloud,
  ExternalLink,
  Keyboard,
  LogOut,
  Monitor,
  Pencil,
  PictureInPicture2,
  Plus,
  Settings,
  Sliders,
  Sparkles,
  Timer,
  Wrench,
} from 'lucide-react';
import type { ActiveTab, ClassSectionDoc } from '../types/classroom';

interface HeaderBarProps {
  sections: ClassSectionDoc[];
  activeSectionId: string;
  teacherEmail: string;
  syncing: boolean;
  activeTab: ActiveTab;
  currentlyOutCount: number;
  currentBellSlotLabel?: string | null;
  presentationUrl: string;
  controllerUrl: string;
  isControllerMode?: boolean;
  onSwitchSection: (sectionId: string) => void;
  onOpenAddSection: () => void;
  onOpenEditSections: () => void;
  onOpenProjector: () => void;
  onOpenSpotlight: () => void;
  onOpenPopoutTimer: () => void;
  onOpenPassPopout: () => void;
  onOpenSettings: () => void;
  onOpenShortcuts: () => void;
  onSignOut: () => void;
  onSwitchTab: (tab: ActiveTab) => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  sections,
  activeSectionId,
  teacherEmail,
  syncing,
  activeTab,
  currentlyOutCount,
  currentBellSlotLabel,
  presentationUrl,
  controllerUrl,
  isControllerMode = false,
  onSwitchSection,
  onOpenAddSection,
  onOpenEditSections,
  onOpenProjector,
  onOpenSpotlight,
  onOpenPopoutTimer,
  onOpenPassPopout,
  onOpenSettings,
  onOpenShortcuts,
  onSignOut,
  onSwitchTab,
}) => {
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!toolsOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (toolsRef.current && !toolsRef.current.contains(e.target as Node)) {
        setToolsOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setToolsOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
    };
  }, [toolsOpen]);

  const tabs: Array<{ id: ActiveTab; label: string }> = [
    { id: 'groups', label: 'Color Groups' },
    { id: 'roster', label: 'Class Rosters' },
    { id: 'passes', label: 'Hall Passes' },
    { id: 'checklist', label: 'Daily Checklist' },
    { id: 'referrals', label: 'Referrals & Emails' },
  ];

  return (
    <>
      <header className="no-print bg-slate-900 border-b border-slate-800/80 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          {/* Left: Brand & Period Switcher */}
          <div className="flex flex-wrap items-center gap-4 sm:gap-6 min-w-0">
            <div className="flex items-center gap-3 shrink-0">
              <div className="w-9 h-9 rounded-xl bg-amber-400 flex items-center justify-center text-black font-black text-lg select-none">
                🐾
              </div>
              <div className="flex items-baseline gap-2.5 min-w-0">
                <h1 className="font-extrabold text-lg sm:text-xl text-white tracking-tight leading-none whitespace-nowrap">
                  {isControllerMode ? 'Tiger Controller' : 'Tiger GroupCraft'}
                </h1>
                {currentBellSlotLabel && (
                  <span className="hidden sm:inline text-xs font-semibold text-amber-300 font-mono-tabular whitespace-nowrap">
                    Bell {currentBellSlotLabel}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="headerSectionSelect"
                className="text-xs font-semibold text-slate-400 whitespace-nowrap"
              >
                Period
              </label>
              <select
                id="headerSectionSelect"
                value={activeSectionId}
                onChange={(e) => onSwitchSection(e.target.value)}
                className="min-h-[40px] bg-slate-950 text-white text-sm font-bold rounded-xl px-3 py-1.5 border border-slate-700/80 focus:outline-none focus:ring-2 focus:ring-amber-400 max-w-[230px] truncate cursor-pointer"
              >
                {sections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Right: Primary Classroom Action + Compact Tools Menu + Settings */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenProjector}
              className="min-h-[42px] px-4 py-2 bg-amber-400 hover:bg-amber-300 text-black font-extrabold text-sm rounded-xl flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Monitor className="w-4 h-4" />
              <span>Projector View</span>
            </button>

            <a
              href={presentationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[42px] px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-sm rounded-xl border border-slate-700 flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              title="Open full-screen Smartboard Presentation in a new tab or window"
            >
              <ExternalLink className="w-4 h-4 shrink-0" />
              <span className="hidden md:inline">Smartboard Tab</span>
            </a>

            <button
              type="button"
              onClick={onOpenPopoutTimer}
              className="min-h-[42px] px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-sm rounded-xl flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Open Large Classroom Timer"
            >
              <Timer className="w-4 h-4 text-amber-300" />
              <span className="hidden sm:inline">Timer</span>
            </button>

            {/* Classroom Tools & Account Drawer */}
            <div ref={toolsRef} className="relative">
              <button
                type="button"
                onClick={() => setToolsOpen((v) => !v)}
                aria-expanded={toolsOpen}
                aria-haspopup="menu"
                className="min-h-[42px] px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-sm rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Wrench className="w-4 h-4 text-slate-300" />
                <span>Tools</span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 transition-transform ${
                    toolsOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {toolsOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-72 bg-slate-900 border border-slate-700 rounded-2xl p-2 shadow-2xl z-40 space-y-1"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsOpen(false);
                      onOpenSpotlight();
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl hover:bg-slate-800 text-left text-sm font-semibold text-slate-100 flex items-center gap-3 cursor-pointer transition-colors"
                  >
                    <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>Spotlight Random Picker</span>
                  </button>

                  <a
                    href={presentationUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    role="menuitem"
                    onClick={() => setToolsOpen(false)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl hover:bg-slate-800 text-left text-sm font-semibold text-slate-100 flex items-center gap-3 transition-colors"
                  >
                    <Monitor className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>Open Smartboard Tab</span>
                  </a>

                  {!isControllerMode && (
                    <a
                      href={controllerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      role="menuitem"
                      onClick={() => setToolsOpen(false)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl hover:bg-slate-800 text-left text-sm font-semibold text-slate-100 flex items-center gap-3 transition-colors"
                    >
                      <Sliders className="w-4 h-4 text-amber-300 shrink-0" />
                      <span>Open Controller Tab</span>
                    </a>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsOpen(false);
                      onOpenPassPopout();
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl hover:bg-slate-800 text-left text-sm font-semibold text-slate-100 flex items-center gap-3 cursor-pointer transition-colors"
                  >
                    <PictureInPicture2 className="w-4 h-4 text-emerald-300 shrink-0" />
                    <span>Pass Kiosk Window</span>
                  </button>

                  <div className="my-1 border-t border-slate-800" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsOpen(false);
                      onOpenAddSection();
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl hover:bg-slate-800 text-left text-sm font-semibold text-slate-100 flex items-center gap-3 cursor-pointer transition-colors"
                  >
                    <Plus className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>Add Class Period</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsOpen(false);
                      onOpenEditSections();
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl hover:bg-slate-800 text-left text-sm font-semibold text-slate-100 flex items-center gap-3 cursor-pointer transition-colors"
                  >
                    <Pencil className="w-4 h-4 text-slate-300 shrink-0" />
                    <span>Rename Class Periods</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsOpen(false);
                      onOpenShortcuts();
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl hover:bg-slate-800 text-left text-sm font-semibold text-slate-100 flex items-center gap-3 cursor-pointer transition-colors"
                  >
                    <Keyboard className="w-4 h-4 text-slate-300 shrink-0" />
                    <span>Keyboard Shortcuts</span>
                  </button>

                  <div className="my-1 border-t border-slate-800" />

                  <div className="px-3 py-2 flex items-center justify-between gap-2 text-xs text-slate-400">
                    <div className="flex items-center gap-2 min-w-0">
                      <Cloud
                        className={`w-3.5 h-3.5 shrink-0 ${
                          syncing ? 'text-amber-400' : 'text-emerald-400'
                        }`}
                      />
                      <span className="truncate">{teacherEmail}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setToolsOpen(false);
                        onSignOut();
                      }}
                      className="text-rose-400 hover:text-rose-300 font-bold flex items-center gap-1 shrink-0 cursor-pointer py-1 px-2 rounded-lg hover:bg-rose-950/50"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onOpenSettings}
              className="min-w-[42px] min-h-[42px] px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white rounded-xl flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              title="Settings, Themes & Group Rules"
              aria-label="Open Settings, Themes & Group Rules"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Primary Workspace Navigation */}
      <nav
        aria-label="Workspace sections"
        className="no-print bg-slate-950/90 border-b border-slate-800/80"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-2 overflow-x-auto py-2">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSwitchTab(tab.id)}
                className={`min-h-[42px] px-4 py-2 rounded-xl font-bold text-sm flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-amber-400 text-black'
                    : 'text-slate-300 hover:text-white hover:bg-slate-900'
                }`}
              >
                <span>{tab.label}</span>
                {tab.id === 'passes' && currentlyOutCount > 0 && (
                  <span
                    className={`font-mono-tabular text-xs font-extrabold ${
                      isActive ? 'text-black/80' : 'text-amber-300'
                    }`}
                  >
                    · {currentlyOutCount} out
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
