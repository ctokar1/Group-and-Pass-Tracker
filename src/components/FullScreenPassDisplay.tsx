import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  CheckCircle2,
  Clock,
  ListOrdered,
  Lock,
  Maximize,
  Minimize,
  Minus,
  Plus,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  MAX_QUARTER_PASSES,
  PASS_STOPLIGHT_OPTIONS,
  type ClassSectionDoc,
  type PassDestination,
  type PassStoplightStatus,
  type StudentDoc,
} from '../types/classroom';
import { type DeadZoneStatus, formatCountdownMMSS } from '../lib/bellSchedule';
import { formatDurationExact } from './PassHistoryTab';

interface FullScreenPassDisplayProps {
  open: boolean;
  section: ClassSectionDoc | undefined;
  students: StudentDoc[];
  maxPasses?: number;
  maxConcurrentPasses?: number;
  warnPassAlertMinutes?: number;
  longPassAlertMinutes?: number;
  deadZone?: DeadZoneStatus;
  onUpdatePassStoplight: (status: PassStoplightStatus) => Promise<void>;
  onUpdateMaxConcurrentPasses: (nextMax: number) => Promise<void>;
  onIssuePass: (student: StudentDoc, destination: PassDestination) => Promise<void>;
  onReturnStudent: (student: StudentDoc) => Promise<void>;
  onAddToQueue: (studentId: string) => Promise<void>;
  onRemoveFromQueue: (studentId: string) => Promise<void>;
  onMoveQueueUp: (studentId: string) => Promise<void>;
  onClose: () => void;
}

const STOPLIGHT_STYLES: Record<
  PassStoplightStatus,
  {
    activeCard: string;
    inactiveCard: string;
    activeLamp: string;
    inactiveLamp: string;
    activeTitle: string;
    activeDesc: string;
    pill: string;
  }
> = {
  red: {
    activeCard:
      'bg-rose-950/80 border-rose-500 shadow-[0_0_30px_rgba(244,63,94,0.28)]',
    inactiveCard:
      'bg-slate-950/70 border-slate-800 opacity-45 hover:opacity-85 hover:border-rose-500/40',
    activeLamp:
      'bg-rose-500 border-rose-200 shadow-[0_0_32px_rgba(244,63,94,0.95)]',
    inactiveLamp: 'bg-rose-950/90 border-rose-900',
    activeTitle: 'text-rose-200',
    activeDesc: 'text-rose-100/90',
    pill: 'bg-rose-500 text-white',
  },
  yellow: {
    activeCard:
      'bg-amber-950/75 border-amber-400 shadow-[0_0_30px_rgba(251,191,36,0.25)]',
    inactiveCard:
      'bg-slate-950/70 border-slate-800 opacity-45 hover:opacity-85 hover:border-amber-400/40',
    activeLamp:
      'bg-amber-400 border-yellow-100 shadow-[0_0_32px_rgba(251,191,36,0.95)]',
    inactiveLamp: 'bg-amber-950/90 border-amber-900',
    activeTitle: 'text-amber-200',
    activeDesc: 'text-amber-100/90',
    pill: 'bg-amber-400 text-black',
  },
  green: {
    activeCard:
      'bg-emerald-950/75 border-emerald-400 shadow-[0_0_30px_rgba(16,185,129,0.28)]',
    inactiveCard:
      'bg-slate-950/70 border-slate-800 opacity-45 hover:opacity-85 hover:border-emerald-400/40',
    activeLamp:
      'bg-emerald-400 border-emerald-100 shadow-[0_0_32px_rgba(52,211,153,0.95)]',
    inactiveLamp: 'bg-emerald-950/90 border-emerald-900',
    activeTitle: 'text-emerald-200',
    activeDesc: 'text-emerald-100/90',
    pill: 'bg-emerald-400 text-black',
  },
};

export const FullScreenPassDisplay: React.FC<FullScreenPassDisplayProps> = ({
  open,
  section,
  students,
  maxPasses = MAX_QUARTER_PASSES,
  maxConcurrentPasses = 1,
  warnPassAlertMinutes = 5,
  longPassAlertMinutes = 8,
  deadZone,
  onUpdatePassStoplight,
  onUpdateMaxConcurrentPasses,
  onIssuePass,
  onReturnStudent,
  onAddToQueue,
  onRemoveFromQueue,
  onMoveQueueUp,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [queueSearch, setQueueSearch] = useState('');
  const [queuePickerId, setQueuePickerId] = useState('');
  const [isBrowserFullscreen, setIsBrowserFullscreen] = useState(false);

  useEffect(() => {
    if (!open) {
      setQueueSearch('');
      setQueuePickerId('');
      return;
    }
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleFsChange = () => {
      setIsBrowserFullscreen(Boolean(document.fullscreenElement));
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        onClose();
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  const studentMap = useMemo(
    () => new Map(students.map((s) => [s.id, s])),
    [students]
  );

  const sortedStudents = useMemo(
    () => [...students].sort((a, b) => a.name.localeCompare(b.name)),
    [students]
  );

  const currentlyOut = useMemo(
    () =>
      students
        .filter((s) => s.outTimestamp > 0)
        .sort((a, b) => a.outTimestamp - b.outTimestamp),
    [students]
  );

  const queuedStudents = useMemo(
    () =>
      (section?.passQueue || [])
        .map((id) => studentMap.get(id))
        .filter((st): st is StudentDoc => Boolean(st && st.outTimestamp <= 0)),
    [section?.passQueue, studentMap]
  );

  const queuedIdSet = useMemo(
    () => new Set(queuedStudents.map((s) => s.id)),
    [queuedStudents]
  );

  const eligibleToQueue = useMemo(
    () =>
      sortedStudents.filter(
        (st) =>
          st.outTimestamp <= 0 &&
          !queuedIdSet.has(st.id) &&
          st.passesUsed < maxPasses
      ),
    [sortedStudents, queuedIdSet, maxPasses]
  );

  const filteredEligibleToQueue = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    if (!q) return eligibleToQueue;
    return eligibleToQueue.filter(
      (st) =>
        st.name.toLowerCase().includes(q) ||
        (st.badgeCode && st.badgeCode.toLowerCase().includes(q))
    );
  }, [eligibleToQueue, queueSearch]);

  useEffect(() => {
    if (
      queuePickerId &&
      !filteredEligibleToQueue.some((st) => st.id === queuePickerId)
    ) {
      setQueuePickerId('');
    }
  }, [filteredEligibleToQueue, queuePickerId]);

  if (!open) return null;

  const stoplight: PassStoplightStatus = section?.passStoplight || 'green';
  const atOutLimit =
    maxConcurrentPasses > 0 && currentlyOut.length >= maxConcurrentPasses;
  const isRedLight = stoplight === 'red';
  const isYellowLight = stoplight === 'yellow';
  const isPausedByRule = isRedLight || Boolean(deadZone?.locked);
  const canSendNext =
    !atOutLimit &&
    !isPausedByRule &&
    Boolean(queuedStudents[0]) &&
    queuedStudents[0].passesUsed < maxPasses;

  const formattedClock = new Date(nowMs).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });

  const handleToggleBrowserFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        const target = containerRef.current || document.documentElement;
        if (target.requestFullscreen) {
          await target.requestFullscreen();
        }
      }
    } catch {
      // Preview iframe may disallow native Fullscreen API; overlay remains full-viewport
    }
  };

  const handleExit = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // ignore exit errors
    }
    onClose();
  };

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 bg-slate-950 text-slate-100 flex flex-col overflow-hidden select-none"
    >
      {/* Top Student-Friendly Header */}
      <header className="bg-slate-900 border-b border-slate-800 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-amber-400 text-black flex items-center justify-center text-2xl font-black shrink-0">
            🚽
          </div>
          <div className="min-w-0">
            <h2 className="font-black text-xl sm:text-2xl text-white tracking-tight truncate">
              Hall Pass &amp; Line Status
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-bold text-slate-300">
              <span className="text-amber-300 truncate">{section?.name || 'Class Period'}</span>
              <span className="text-slate-600">·</span>
              <span className="font-mono-tabular text-slate-200">{formattedClock}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {deadZone?.locked && (
            <span className="px-3 py-1.5 rounded-xl bg-rose-950 border border-rose-500 text-rose-200 font-black text-xs sm:text-sm flex items-center gap-1.5 font-mono-tabular">
              <Lock className="w-4 h-4 text-rose-400" />
              Dead Zone · {formatCountdownMMSS(deadZone.unlockCountdownSeconds)}
            </span>
          )}

          <span
            className={`px-3.5 py-1.5 rounded-xl font-black text-xs sm:text-sm font-mono-tabular border ${
              atOutLimit
                ? 'bg-amber-400/20 border-amber-400 text-amber-300'
                : 'bg-emerald-500/15 border-emerald-500/60 text-emerald-300'
            }`}
          >
            {maxConcurrentPasses === 0
              ? `${currentlyOut.length} Out`
              : `${currentlyOut.length} / ${maxConcurrentPasses} Out`}
          </span>

          {/* Quick Allowed-Out Limit Control */}
          <div
            className="flex items-center gap-1 bg-slate-950 border border-slate-700 rounded-xl p-1"
            title="Change how many students are allowed out at a time"
          >
            <span className="text-[11px] font-extrabold text-slate-400 pl-2 pr-1 whitespace-nowrap">
              Allowed Out:
            </span>
            <button
              type="button"
              onClick={() =>
                void onUpdateMaxConcurrentPasses(
                  maxConcurrentPasses === 0 ? 1 : Math.max(1, maxConcurrentPasses - 1)
                )
              }
              disabled={maxConcurrentPasses === 1}
              className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-amber-300 flex items-center justify-center cursor-pointer disabled:cursor-not-allowed transition-colors"
              title="Decrease students allowed out"
              aria-label="Decrease students allowed out"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="min-w-[2.25rem] text-center font-mono-tabular font-black text-xs sm:text-sm text-amber-300 px-1">
              {maxConcurrentPasses === 0 ? '∞' : maxConcurrentPasses}
            </span>
            <button
              type="button"
              onClick={() =>
                void onUpdateMaxConcurrentPasses(
                  maxConcurrentPasses === 0 ? 1 : Math.min(30, maxConcurrentPasses + 1)
                )
              }
              disabled={maxConcurrentPasses >= 30}
              className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-amber-300 flex items-center justify-center cursor-pointer disabled:cursor-not-allowed transition-colors"
              title="Increase students allowed out"
              aria-label="Increase students allowed out"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                void onUpdateMaxConcurrentPasses(maxConcurrentPasses === 0 ? 1 : 0)
              }
              className={`px-2 h-7 rounded-lg text-[11px] font-black transition-colors cursor-pointer ${
                maxConcurrentPasses === 0
                  ? 'bg-amber-400 text-black'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
              }`}
              title={
                maxConcurrentPasses === 0
                  ? 'Currently unlimited — click to limit to 1 student'
                  : 'Set to Unlimited students out'
              }
            >
              Unlimited
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleToggleBrowserFullscreen()}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs sm:text-sm rounded-xl border border-slate-700 flex items-center gap-1.5 cursor-pointer"
            title={isBrowserFullscreen ? 'Exit Browser Fullscreen' : 'Expand to Browser Fullscreen'}
          >
            {isBrowserFullscreen ? (
              <Minimize className="w-4 h-4" />
            ) : (
              <Maximize className="w-4 h-4" />
            )}
            <span className="hidden sm:inline">
              {isBrowserFullscreen ? 'Windowed' : 'Browser Fullscreen'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleExit()}
            className="px-3.5 py-2 bg-slate-800 hover:bg-rose-950 hover:text-rose-200 text-slate-200 font-extrabold text-xs sm:text-sm rounded-xl border border-slate-700 flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
            Exit
          </button>
        </div>
      </header>

      {/* Main Split Stage: Left = Out & Queue | Right = Large Stoplight */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_340px] xl:grid-cols-[1fr_410px] gap-4 sm:gap-5 p-4 sm:p-6 overflow-y-auto lg:overflow-hidden">
        {/* LEFT COLUMN: Who Is Out & Who Is Next In Line */}
        <div className="flex flex-col gap-4 sm:gap-5 min-h-0">
          {/* 1. WHO IS CURRENTLY OUT */}
          <section className="bg-slate-900/90 border border-slate-800 rounded-3xl p-4 sm:p-6 flex flex-col gap-4 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="relative flex h-3.5 w-3.5">
                  <span
                    className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                      currentlyOut.length > 0
                        ? 'bg-amber-400'
                        : isRedLight
                        ? 'bg-rose-500'
                        : isYellowLight
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                    }`}
                  />
                  <span
                    className={`relative inline-flex rounded-full h-3.5 w-3.5 ${
                      currentlyOut.length > 0
                        ? 'bg-amber-400'
                        : isRedLight
                        ? 'bg-rose-500'
                        : isYellowLight
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                    }`}
                  />
                </span>
                <h3 className="text-sm sm:text-base font-black uppercase tracking-wider text-slate-300">
                  Who Is Out Right Now
                </h3>
              </div>

              {currentlyOut.length > 0 && !atOutLimit && !isRedLight && !deadZone?.locked && (
                <span className="text-xs sm:text-sm font-black text-emerald-300 bg-emerald-950/60 border border-emerald-500/40 px-3 py-1 rounded-xl">
                  {maxConcurrentPasses === 0
                    ? 'More pass slots open'
                    : `${maxConcurrentPasses - currentlyOut.length} pass ${
                        maxConcurrentPasses - currentlyOut.length === 1 ? 'slot' : 'slots'
                      } still open`}
                </span>
              )}
            </div>

            {currentlyOut.length === 0 ? (
              <div
                className={`rounded-2xl border-2 p-5 sm:p-7 flex flex-wrap items-center justify-between gap-4 ${
                  isRedLight || deadZone?.locked
                    ? 'bg-rose-950/35 border-rose-500/70'
                    : isYellowLight
                    ? 'bg-amber-950/30 border-amber-400/70'
                    : 'bg-emerald-950/30 border-emerald-500/75'
                }`}
              >
                <div className="space-y-1.5 min-w-0">
                  <div
                    className={`text-xs sm:text-sm font-black uppercase tracking-wider flex items-center gap-2 ${
                      isRedLight || deadZone?.locked
                        ? 'text-rose-300'
                        : isYellowLight
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                    }`}
                  >
                    {isRedLight || deadZone?.locked ? (
                      <Lock className="w-4 h-4" />
                    ) : (
                      <UserCheck className="w-4 h-4" />
                    )}
                    {isRedLight
                      ? 'Red Light — No Passes'
                      : deadZone?.locked
                      ? `Dead Zone (${deadZone.reason})`
                      : isYellowLight
                      ? 'Yellow Light — Work Complete Only'
                      : 'Green Light — Pass Available'}
                  </div>
                  <div className="text-2xl sm:text-4xl font-black text-white tracking-tight">
                    {isRedLight
                      ? 'Bathroom Passes Paused'
                      : deadZone?.locked
                      ? `Unlocks in ${formatCountdownMMSS(deadZone.unlockCountdownSeconds)}`
                      : 'No One Is Currently Out'}
                  </div>
                  <p className="text-sm sm:text-base font-semibold text-slate-300">
                    {isRedLight
                      ? 'Hold passes until the stoplight changes to yellow or green.'
                      : deadZone?.locked
                      ? 'Standard passes pause during the first and last minutes of class.'
                      : isYellowLight
                      ? 'Passes are allowed only if your classwork is complete.'
                      : 'Bathroom passes are open — check the line below to see who goes next.'}
                  </p>
                </div>

                {canSendNext && queuedStudents[0] && (
                  <button
                    type="button"
                    onClick={() => void onIssuePass(queuedStudents[0], 'Restroom')}
                    className="px-5 py-3.5 bg-amber-400 hover:bg-amber-300 text-black font-black text-base sm:text-lg rounded-2xl flex items-center gap-2 shadow-xl cursor-pointer shrink-0 transition-transform active:scale-95"
                  >
                    <CheckCircle2 className="w-5 h-5" />
                    Send Next: {queuedStudents[0].name}
                  </button>
                )}
              </div>
            ) : (
              <div
                className={`grid gap-3.5 max-h-[34vh] overflow-y-auto pr-1 ${
                  currentlyOut.length === 1
                    ? 'grid-cols-1'
                    : 'grid-cols-1 md:grid-cols-2'
                }`}
              >
                {currentlyOut.map((st) => {
                  const elapsedSec = Math.max(0, Math.floor((nowMs - st.outTimestamp) / 1000));
                  const isCritical = elapsedSec >= longPassAlertMinutes * 60;
                  const isWarning = !isCritical && elapsedSec >= warnPassAlertMinutes * 60;
                  const singleMode = currentlyOut.length === 1;

                  return (
                    <div
                      key={st.id}
                      className={`rounded-2xl border-2 p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4 ${
                        isCritical
                          ? 'bg-rose-950/55 border-rose-500 animate-pulse'
                          : isWarning
                          ? 'bg-amber-950/45 border-amber-400'
                          : 'bg-slate-950 border-amber-400/80'
                      }`}
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-xs font-black uppercase tracking-wider px-2.5 py-0.5 rounded-lg ${
                              isCritical
                                ? 'bg-rose-500 text-white'
                                : isWarning
                                ? 'bg-amber-400 text-black'
                                : 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                            }`}
                          >
                            {isCritical
                              ? `OVERDUE (${longPassAlertMinutes}m+)`
                              : isWarning
                              ? `Check Soon (${warnPassAlertMinutes}m+)`
                              : 'Currently Out'}
                          </span>
                          <span className="text-xs sm:text-sm font-extrabold px-2.5 py-0.5 rounded-lg bg-slate-800 text-slate-200 border border-slate-700">
                            {st.activeDestination || 'Restroom'}
                          </span>
                        </div>

                        <div
                          className={`font-black text-white tracking-tight truncate ${
                            singleMode
                              ? 'text-3xl sm:text-5xl xl:text-6xl'
                              : 'text-2xl sm:text-3xl'
                          }`}
                        >
                          {st.name}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 sm:gap-4 shrink-0">
                        <div
                          className={`font-mono-tabular font-black flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-slate-900 border ${
                            isCritical
                              ? 'border-rose-500 text-rose-300'
                              : isWarning
                              ? 'border-amber-400 text-amber-300'
                              : 'border-slate-700 text-emerald-300'
                          } ${singleMode ? 'text-2xl sm:text-4xl' : 'text-xl sm:text-2xl'}`}
                        >
                          {isCritical ? (
                            <AlertTriangle className="w-6 h-6 shrink-0" />
                          ) : (
                            <Clock className="w-6 h-6 shrink-0" />
                          )}
                          <span>{formatDurationExact(elapsedSec)}</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => void onReturnStudent(st)}
                          className="px-4 sm:px-5 py-3 sm:py-3.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-sm sm:text-base rounded-2xl flex items-center gap-2 shadow-lg cursor-pointer transition-transform active:scale-95"
                        >
                          <CheckCircle2 className="w-5 h-5" />
                          I&apos;m Back
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 2. WHO IS NEXT IN LINE */}
          <section className="bg-slate-900/90 border border-slate-800 rounded-3xl p-4 sm:p-6 flex-1 min-h-0 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <ListOrdered className="w-5 h-5 text-amber-400" />
                <h3 className="text-sm sm:text-base font-black uppercase tracking-wider text-slate-200">
                  Next In Line ({queuedStudents.length})
                </h3>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const targetId = queuePickerId || filteredEligibleToQueue[0]?.id;
                  if (targetId) {
                    void onAddToQueue(targetId);
                    setQueuePickerId('');
                    setQueueSearch('');
                  }
                }}
                className="flex flex-wrap items-center gap-2"
              >
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={queueSearch}
                    onChange={(e) => setQueueSearch(e.target.value)}
                    disabled={eligibleToQueue.length === 0}
                    placeholder="Search student..."
                    aria-label="Search student to add to line"
                    className="bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-7 py-1.5 text-xs sm:text-sm font-bold text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-40 w-40 sm:w-48"
                  />
                  {queueSearch && (
                    <button
                      type="button"
                      onClick={() => setQueueSearch('')}
                      aria-label="Clear student search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <select
                  value={queuePickerId || (filteredEligibleToQueue[0]?.id ?? '')}
                  onChange={(e) => setQueuePickerId(e.target.value)}
                  disabled={filteredEligibleToQueue.length === 0}
                  aria-label="Select student to add to restroom line"
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs sm:text-sm font-bold text-white focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-40 max-w-[210px]"
                >
                  {eligibleToQueue.length === 0 ? (
                    <option value="">No eligible students left</option>
                  ) : filteredEligibleToQueue.length === 0 ? (
                    <option value="">No matching students</option>
                  ) : (
                    filteredEligibleToQueue.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name} ({Math.max(0, maxPasses - st.passesUsed)}/{maxPasses})
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="submit"
                  disabled={filteredEligibleToQueue.length === 0}
                  className="px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-black font-black text-xs sm:text-sm rounded-xl flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Join Line
                </button>
              </form>
            </div>

            {queuedStudents.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-6 px-4">
                <div className="text-xl sm:text-2xl font-black text-slate-400">
                  No one is waiting in line right now
                </div>
                <p className="text-sm text-slate-500 mt-1">
                  Use &ldquo;Join Line&rdquo; above or the Door Kiosk to reserve the next spot.
                </p>
              </div>
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
                {/* #1 UP NEXT Hero Card */}
                {queuedStudents[0] && (
                  <div className="rounded-2xl border-2 border-amber-400/80 bg-amber-950/30 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-amber-400 text-black font-black text-xl sm:text-2xl font-mono-tabular flex items-center justify-center shrink-0">
                        #1
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-black uppercase tracking-wider text-amber-300">
                          Up Next in Line
                        </div>
                        <div className="text-2xl sm:text-4xl font-black text-white truncate">
                          {queuedStudents[0].name}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {canSendNext && (
                        <button
                          type="button"
                          onClick={() => void onIssuePass(queuedStudents[0], 'Restroom')}
                          className="px-4 sm:px-5 py-2.5 sm:py-3 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-sm sm:text-base rounded-xl flex items-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Go Now
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void onRemoveFromQueue(queuedStudents[0].id)}
                        className="p-2.5 bg-slate-800 hover:bg-rose-950 text-slate-400 hover:text-rose-300 rounded-xl border border-slate-700 cursor-pointer"
                        title={`Remove ${queuedStudents[0].name} from line`}
                        aria-label={`Remove ${queuedStudents[0].name} from line`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}

                {/* #2+ Queue */}
                {queuedStudents.length > 1 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {queuedStudents.slice(1).map((st, sliceIdx) => {
                      const pos = sliceIdx + 2;
                      return (
                        <div
                          key={st.id}
                          className="rounded-2xl border border-slate-800 bg-slate-950 px-4 py-3.5 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-10 h-10 rounded-xl bg-slate-800 text-slate-200 font-black text-base font-mono-tabular flex items-center justify-center shrink-0">
                              #{pos}
                            </span>
                            <span className="text-lg sm:text-xl font-extrabold text-white truncate">
                              {st.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => void onMoveQueueUp(st.id)}
                              className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-amber-300 rounded-xl cursor-pointer"
                              title={`Move ${st.name} up`}
                              aria-label={`Move ${st.name} up`}
                            >
                              <ArrowUp className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onRemoveFromQueue(st.id)}
                              className="p-2 bg-slate-800 hover:bg-rose-950 text-slate-400 hover:text-rose-300 rounded-xl cursor-pointer"
                              title={`Remove ${st.name} from line`}
                              aria-label={`Remove ${st.name} from line`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT SIDEBAR: LARGE CLASSROOM STOPLIGHT */}
        <aside className="bg-slate-900 border-2 border-slate-700/90 rounded-[2rem] p-4 sm:p-5 flex flex-col gap-3.5 min-h-[420px] lg:min-h-0 shadow-2xl">
          <div className="flex items-center justify-between px-1 shrink-0">
            <div>
              <h3 className="text-sm sm:text-base font-black uppercase tracking-wider text-white">
                Pass Stoplight
              </h3>
              <p className="text-xs text-slate-400 font-semibold">
                Tap a light to change classroom status
              </p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-lg text-xs font-black uppercase tracking-wider ${STOPLIGHT_STYLES[stoplight].pill}`}
            >
              {stoplight}
            </span>
          </div>

          <div className="flex-1 flex flex-col justify-between gap-3 min-h-0">
            {PASS_STOPLIGHT_OPTIONS.map((opt) => {
              const isActive = stoplight === opt.id;
              const style = STOPLIGHT_STYLES[opt.id];

              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => void onUpdatePassStoplight(opt.id)}
                  aria-pressed={isActive}
                  className={`flex-1 min-h-0 rounded-2xl border-2 px-4 py-3 sm:px-5 sm:py-4 flex items-center gap-4 text-left transition-all cursor-pointer ${
                    isActive ? style.activeCard : style.inactiveCard
                  }`}
                >
                  {/* Large Glowing Stoplight Lamp */}
                  <div
                    className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full border-4 shrink-0 flex items-center justify-center transition-all ${
                      isActive ? style.activeLamp : style.inactiveLamp
                    }`}
                  >
                    {isActive && (
                      <span className="w-4 h-4 rounded-full bg-white/80" />
                    )}
                  </div>

                  {/* Bold Student-Readable Label */}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-black uppercase tracking-wider px-2 py-0.5 rounded-md ${
                          isActive
                            ? style.pill
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {opt.colorName}
                      </span>
                    </div>
                    <div
                      className={`text-lg sm:text-2xl font-black leading-tight ${
                        isActive ? style.activeTitle : 'text-slate-300'
                      }`}
                    >
                      {opt.ruleTitle}
                    </div>
                    <p
                      className={`text-xs sm:text-sm font-semibold leading-snug ${
                        isActive ? style.activeDesc : 'text-slate-500'
                      }`}
                    >
                      {opt.ruleDescription}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
};
