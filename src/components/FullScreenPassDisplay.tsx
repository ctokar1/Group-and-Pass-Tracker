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
  ShieldCheck,
  Ticket,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  MAX_QUARTER_PASSES,
  PASS_DESTINATIONS,
  PASS_STOPLIGHT_OPTIONS,
  type ClassSectionDoc,
  type PassDestination,
  type PassStoplightStatus,
  type StudentDoc,
} from '../types/classroom';
import { type DeadZoneStatus, formatCountdownMMSS } from '../lib/bellSchedule';
import { formatDurationExact } from './PassHistoryTab';
import { PassTicketIcons } from './PassTicketIcons';

interface FullScreenPassDisplayProps {
  open: boolean;
  section: ClassSectionDoc | undefined;
  students: StudentDoc[];
  maxPasses?: number;
  maxConcurrentPasses?: number;
  warnPassAlertMinutes?: number;
  longPassAlertMinutes?: number;
  exemptDestinations?: PassDestination[];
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
    badge: string;
  }
> = {
  red: {
    activeCard: 'bg-rose-950/75 border-rose-500',
    inactiveCard:
      'bg-slate-950/60 border-slate-800 opacity-55 hover:opacity-90 hover:border-rose-500/50',
    activeLamp: 'bg-rose-500 border-rose-200 ring-4 ring-rose-500/25',
    inactiveLamp: 'bg-rose-950 border-rose-900',
    activeTitle: 'text-rose-200',
    activeDesc: 'text-rose-100/90',
    badge: 'bg-rose-500 text-white',
  },
  yellow: {
    activeCard: 'bg-amber-950/70 border-amber-400',
    inactiveCard:
      'bg-slate-950/60 border-slate-800 opacity-55 hover:opacity-90 hover:border-amber-400/50',
    activeLamp: 'bg-amber-400 border-yellow-100 ring-4 ring-amber-400/25',
    inactiveLamp: 'bg-amber-950 border-amber-900',
    activeTitle: 'text-amber-200',
    activeDesc: 'text-amber-100/90',
    badge: 'bg-amber-400 text-black',
  },
  green: {
    activeCard: 'bg-emerald-950/70 border-emerald-400',
    inactiveCard:
      'bg-slate-950/60 border-slate-800 opacity-55 hover:opacity-90 hover:border-emerald-400/50',
    activeLamp: 'bg-emerald-400 border-emerald-100 ring-4 ring-emerald-400/25',
    inactiveLamp: 'bg-emerald-950 border-emerald-900',
    activeTitle: 'text-emerald-200',
    activeDesc: 'text-emerald-100/90',
    badge: 'bg-emerald-400 text-black',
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
  exemptDestinations = ['Nurse', 'Counselor'],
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
  const [selectedDestination, setSelectedDestination] = useState<PassDestination>('Restroom');
  const [queueSearch, setQueueSearch] = useState('');
  const [queuePickerId, setQueuePickerId] = useState('');
  const [isBrowserFullscreen, setIsBrowserFullscreen] = useState(false);
  const [busy, setBusy] = useState(false);

  const runAction = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!open) {
      setSelectedDestination('Restroom');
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

  const exemptSet = useMemo(() => new Set(exemptDestinations), [exemptDestinations]);
  const isSelectedExempt = exemptSet.has(selectedDestination);
  const selectedDestMeta =
    PASS_DESTINATIONS.find((d) => d.id === selectedDestination) || PASS_DESTINATIONS[0];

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

  const selectableStudents = useMemo(
    () =>
      sortedStudents.filter(
        (st) =>
          st.outTimestamp <= 0 &&
          (st.passesUsed < maxPasses || isSelectedExempt)
      ),
    [sortedStudents, maxPasses, isSelectedExempt]
  );

  const filteredSelectableStudents = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    if (!q) return selectableStudents;
    return selectableStudents.filter(
      (st) =>
        st.name.toLowerCase().includes(q) ||
        (st.badgeCode && st.badgeCode.toLowerCase().includes(q))
    );
  }, [selectableStudents, queueSearch]);

  useEffect(() => {
    if (
      queuePickerId &&
      !filteredSelectableStudents.some((st) => st.id === queuePickerId)
    ) {
      setQueuePickerId('');
    }
  }, [filteredSelectableStudents, queuePickerId]);

  if (!open) return null;

  const stoplight: PassStoplightStatus = section?.passStoplight || 'green';
  const atOutLimit =
    maxConcurrentPasses > 0 && currentlyOut.length >= maxConcurrentPasses;
  const isRedLight = stoplight === 'red';
  const isYellowLight = stoplight === 'yellow';
  const isPausedByRule = (isRedLight || Boolean(deadZone?.locked)) && !isSelectedExempt;
  const canSendNext =
    !atOutLimit &&
    !isPausedByRule &&
    Boolean(queuedStudents[0]) &&
    (queuedStudents[0].passesUsed < maxPasses || isSelectedExempt);

  const activePickerStudent =
    filteredSelectableStudents.find((st) => st.id === queuePickerId) ||
    filteredSelectableStudents[0] ||
    null;
  const canDirectIssueSelected =
    Boolean(activePickerStudent) &&
    !atOutLimit &&
    !isPausedByRule &&
    ((activePickerStudent?.passesUsed ?? maxPasses) < maxPasses || isSelectedExempt);
  const canJoinLineSelected =
    Boolean(activePickerStudent) &&
    !queuedIdSet.has(activePickerStudent!.id) &&
    (activePickerStudent?.passesUsed ?? maxPasses) < maxPasses;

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
      {/* Clean Classroom Header */}
      <header className="bg-slate-900 border-b border-slate-800 px-5 sm:px-7 py-3.5 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="min-w-0">
          <h2 className="font-bold text-xl sm:text-2xl text-white tracking-tight truncate">
            Hall Passes
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-300 mt-0.5">
            <span className="text-amber-300 truncate">{section?.name || 'Class Period'}</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="font-mono-tabular text-slate-200">{formattedClock}</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span
              className={`font-mono-tabular ${
                atOutLimit ? 'text-amber-300' : 'text-emerald-400'
              }`}
            >
              {maxConcurrentPasses === 0
                ? `${currentlyOut.length} out`
                : `${currentlyOut.length} of ${maxConcurrentPasses} out`}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {deadZone?.locked && (
            <span className="min-h-[40px] px-3.5 rounded-xl bg-rose-950 border border-rose-500 text-rose-200 font-bold text-sm flex items-center gap-2 font-mono-tabular">
              <Lock className="w-4 h-4 text-rose-400 shrink-0" />
              Dead Zone · {formatCountdownMMSS(deadZone.unlockCountdownSeconds)}
            </span>
          )}

          {/* Allowed-Out Stepper */}
          <div
            className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-xl p-1"
            title="Change how many students are allowed out at a time"
          >
            <span className="text-xs font-semibold text-slate-400 pl-2.5 pr-1 whitespace-nowrap">
              Allowed out:
            </span>
            <button
              type="button"
              onClick={() =>
                void onUpdateMaxConcurrentPasses(
                  maxConcurrentPasses === 0 ? 1 : Math.max(1, maxConcurrentPasses - 1)
                )
              }
              disabled={maxConcurrentPasses === 1}
              className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-amber-300 flex items-center justify-center cursor-pointer disabled:cursor-not-allowed transition-colors"
              title="Decrease students allowed out"
              aria-label="Decrease students allowed out"
            >
              <Minus className="w-4 h-4" />
            </button>
            <span className="min-w-[2.5rem] text-center font-mono-tabular font-bold text-sm text-amber-300 px-1">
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
              className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-amber-300 flex items-center justify-center cursor-pointer disabled:cursor-not-allowed transition-colors"
              title="Increase students allowed out"
              aria-label="Increase students allowed out"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() =>
                void onUpdateMaxConcurrentPasses(maxConcurrentPasses === 0 ? 1 : 0)
              }
              className={`min-h-[36px] px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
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
            className="min-h-[42px] px-3.5 bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm rounded-xl flex items-center gap-2 cursor-pointer whitespace-nowrap"
            title={isBrowserFullscreen ? 'Exit Browser Fullscreen' : 'Expand to Browser Fullscreen'}
          >
            {isBrowserFullscreen ? (
              <Minimize className="w-4 h-4" />
            ) : (
              <Maximize className="w-4 h-4" />
            )}
            <span className="hidden sm:inline">
              {isBrowserFullscreen ? 'Windowed' : 'Fullscreen'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleExit()}
            className="min-h-[42px] px-4 bg-slate-800 hover:bg-rose-950 hover:text-rose-200 text-slate-100 font-bold text-sm rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <X className="w-4 h-4" />
            Exit
          </button>
        </div>
      </header>

      {/* Main Split Stage: Left = Out & Queue | Right = Large Stoplight */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_340px] xl:grid-cols-[1fr_400px] gap-5 p-5 sm:p-6 overflow-y-auto lg:overflow-hidden">
        {/* LEFT COLUMN */}
        <div className="flex flex-col gap-5 min-h-0">
          {/* Pass Destination Selector */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-slate-300 mr-1">
                Pass for:
              </span>
              {PASS_DESTINATIONS.map((dest) => {
                const active = selectedDestination === dest.id;
                return (
                  <button
                    key={dest.id}
                    type="button"
                    onClick={() => setSelectedDestination(dest.id)}
                    aria-pressed={active}
                    className={`min-h-[40px] px-4 py-2 rounded-xl text-sm font-bold border transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-amber-400 text-black border-amber-300'
                        : 'bg-slate-950 hover:bg-slate-800 text-slate-200 border-slate-800'
                    }`}
                  >
                    {dest.label}
                  </button>
                );
              })}
            </div>

            {isSelectedExempt && (
              <span className="text-sm font-semibold text-emerald-400 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                {selectedDestMeta.label} does not use a pass ticket
              </span>
            )}
          </div>

          {/* 1. WHO IS CURRENTLY OUT */}
          <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col gap-4 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-200">
                Who Is Out Right Now
              </h3>

              {currentlyOut.length > 0 && !atOutLimit && !isPausedByRule && (
                <span className="text-sm font-semibold text-emerald-400">
                  {maxConcurrentPasses === 0
                    ? 'More pass slots open'
                    : `${maxConcurrentPasses - currentlyOut.length} pass ${
                        maxConcurrentPasses - currentlyOut.length === 1 ? 'slot' : 'slots'
                      } open`}
                </span>
              )}
            </div>

            {currentlyOut.length === 0 ? (
              <div
                className={`rounded-2xl border p-6 sm:p-7 flex flex-wrap items-center justify-between gap-4 ${
                  isRedLight || deadZone?.locked
                    ? 'bg-rose-950/30 border-rose-500/70'
                    : isYellowLight
                    ? 'bg-amber-950/25 border-amber-400/70'
                    : 'bg-emerald-950/25 border-emerald-500/70'
                }`}
              >
                <div className="space-y-1.5 min-w-0">
                  <div
                    className={`text-sm font-bold flex items-center gap-2 ${
                      isRedLight || deadZone?.locked
                        ? 'text-rose-300'
                        : isYellowLight
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                    }`}
                  >
                    {isRedLight || deadZone?.locked ? (
                      <Lock className="w-4 h-4 shrink-0" />
                    ) : (
                      <UserCheck className="w-4 h-4 shrink-0" />
                    )}
                    {isRedLight
                      ? 'Red Light — No Passes'
                      : deadZone?.locked
                      ? `Dead Zone (${deadZone.reason})`
                      : isYellowLight
                      ? 'Yellow Light — Work Complete Only'
                      : 'Green Light — Pass Available'}
                  </div>
                  <div className="text-3xl sm:text-4xl font-bold text-white tracking-tight">
                    {isRedLight
                      ? 'Hall Passes Paused'
                      : deadZone?.locked
                      ? `Unlocks in ${formatCountdownMMSS(deadZone.unlockCountdownSeconds)}`
                      : 'No One Is Out'}
                  </div>
                  <p className="text-sm sm:text-base text-slate-300">
                    {isRedLight
                      ? isSelectedExempt
                        ? `${selectedDestMeta.label} passes remain available if needed.`
                        : 'Wait until the stoplight changes to yellow or green.'
                      : deadZone?.locked
                      ? isSelectedExempt
                        ? `${selectedDestMeta.label} passes remain available during dead zone.`
                        : 'Standard passes pause during the first and last minutes of class.'
                      : isYellowLight
                      ? 'Passes are allowed only if your classwork is complete.'
                      : 'Choose a pass destination above, then send a student out or join the line.'}
                  </p>
                </div>

                {canSendNext && queuedStudents[0] && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runAction(() => onIssuePass(queuedStudents[0], selectedDestination))
                    }
                    className="min-h-[50px] px-6 py-3 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black font-bold text-base sm:text-lg rounded-2xl flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed shrink-0 transition-colors"
                  >
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                    Send Next: {queuedStudents[0].name} · {selectedDestMeta.shortLabel}
                  </button>
                )}
              </div>
            ) : (
              <div
                className={`grid gap-4 max-h-[34vh] overflow-y-auto pr-1 ${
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
                      className={`rounded-2xl border p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 ${
                        isCritical
                          ? 'bg-rose-950/50 border-rose-500'
                          : isWarning
                          ? 'bg-amber-950/40 border-amber-400'
                          : 'bg-slate-950 border-amber-400/75'
                      }`}
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
                          <span
                            className={
                              isCritical
                                ? 'text-rose-400'
                                : isWarning
                                ? 'text-amber-300'
                                : 'text-emerald-400'
                            }
                          >
                            {isCritical
                              ? `OVERDUE (${longPassAlertMinutes}m+)`
                              : isWarning
                              ? `Check Soon (${warnPassAlertMinutes}m+)`
                              : 'Currently Out'}
                          </span>
                          <span className="text-slate-600" aria-hidden="true">·</span>
                          <span className="text-slate-300">
                            {st.activeDestination || 'Restroom'}
                          </span>
                        </div>

                        <div
                          className={`font-bold text-white tracking-tight truncate ${
                            singleMode
                              ? 'text-3xl sm:text-5xl'
                              : 'text-2xl sm:text-3xl'
                          }`}
                        >
                          {st.name}
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                          <PassTicketIcons
                            passesUsed={st.passesUsed}
                            maxPasses={maxPasses}
                            size="md"
                          />
                          <span className="text-sm font-mono-tabular font-semibold text-slate-400">
                            {Math.max(0, maxPasses - st.passesUsed)} of {maxPasses} left
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3.5 shrink-0">
                        <div
                          className={`font-mono-tabular font-bold flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-slate-900 border ${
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
                          disabled={busy}
                          onClick={() => void runAction(() => onReturnStudent(st))}
                          className="min-h-[48px] px-5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-bold text-base rounded-2xl flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed transition-colors"
                        >
                          <CheckCircle2 className="w-5 h-5 shrink-0" />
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
          <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 flex-1 min-h-0 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4 shrink-0">
              <div className="flex items-center gap-2.5">
                <ListOrdered className="w-5 h-5 text-amber-400 shrink-0" />
                <h3 className="text-base font-bold text-white">
                  Next In Line ({queuedStudents.length})
                </h3>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (busy) return;
                  if (activePickerStudent && canJoinLineSelected) {
                    void runAction(() => onAddToQueue(activePickerStudent.id)).then(() => {
                      setQueuePickerId('');
                      setQueueSearch('');
                    });
                  } else if (activePickerStudent && canDirectIssueSelected) {
                    void runAction(() => onIssuePass(activePickerStudent, selectedDestination)).then(
                      () => {
                        setQueuePickerId('');
                        setQueueSearch('');
                      }
                    );
                  }
                }}
                className="flex flex-wrap items-center gap-2.5"
              >
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={queueSearch}
                    onChange={(e) => setQueueSearch(e.target.value)}
                    disabled={selectableStudents.length === 0}
                    placeholder="Find student..."
                    aria-label="Search student to send out or add to line"
                    className="min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-8 py-2 text-sm font-medium text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-40 w-44"
                  />
                  {queueSearch && (
                    <button
                      type="button"
                      onClick={() => setQueueSearch('')}
                      aria-label="Clear student search"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <select
                  value={activePickerStudent?.id ?? ''}
                  onChange={(e) => setQueuePickerId(e.target.value)}
                  disabled={filteredSelectableStudents.length === 0}
                  aria-label="Select student to send out or add to line"
                  className="min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-40 max-w-[220px]"
                >
                  {selectableStudents.length === 0 ? (
                    <option value="">No eligible students left</option>
                  ) : filteredSelectableStudents.length === 0 ? (
                    <option value="">No matching students</option>
                  ) : (
                    filteredSelectableStudents.map((st) => {
                      const remaining = Math.max(0, maxPasses - st.passesUsed);
                      const suffix =
                        remaining === 0 && isSelectedExempt
                          ? 'Exempt'
                          : `${remaining}/${maxPasses}`;
                      return (
                        <option key={st.id} value={st.id}>
                          {st.name} ({suffix})
                        </option>
                      );
                    })
                  )}
                </select>

                <button
                  type="button"
                  onClick={() => {
                    if (activePickerStudent && canDirectIssueSelected) {
                      void runAction(() => onIssuePass(activePickerStudent, selectedDestination)).then(
                        () => {
                          setQueuePickerId('');
                          setQueueSearch('');
                        }
                      );
                    }
                  }}
                  disabled={busy || !canDirectIssueSelected}
                  title={
                    atOutLimit
                      ? 'Pass limit reached — add student to line instead'
                      : isPausedByRule
                      ? 'Passes are paused right now'
                      : `Send student out for ${selectedDestMeta.label}`
                  }
                  className="min-h-[42px] px-4 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-black font-bold text-sm rounded-xl flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed shrink-0 whitespace-nowrap"
                >
                  <Ticket className="w-4 h-4 shrink-0" />
                  Send Out ({selectedDestMeta.shortLabel})
                </button>

                <button
                  type="submit"
                  disabled={busy || !canJoinLineSelected}
                  title={
                    activePickerStudent && queuedIdSet.has(activePickerStudent.id)
                      ? 'Student is already in line'
                      : activePickerStudent && activePickerStudent.passesUsed >= maxPasses
                      ? 'No quarter passes remaining to join line'
                      : 'Add student to waiting line'
                  }
                  className="min-h-[42px] px-4 bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-black font-bold text-sm rounded-xl flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed shrink-0 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  Join Line
                </button>
              </form>
            </div>

            {queuedStudents.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4 gap-3">
                <div>
                  <div className="text-xl sm:text-2xl font-bold text-slate-300">
                    No one is waiting in line right now
                  </div>
                  <p className="text-sm text-slate-400 mt-1.5">
                    Choose a pass purpose above, then select Send Out or Join Line.
                  </p>
                </div>
                {(queueSearch.trim() || queuePickerId) && activePickerStudent && (
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                    <span className="text-sm font-bold text-white">
                      {activePickerStudent.name}
                    </span>
                    <PassTicketIcons
                      passesUsed={activePickerStudent.passesUsed}
                      maxPasses={maxPasses}
                      size="md"
                    />
                    <span className="text-sm font-mono-tabular font-semibold text-slate-400">
                      {Math.max(0, maxPasses - activePickerStudent.passesUsed)}/{maxPasses} left
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
                {/* #1 UP NEXT Hero Card */}
                {queuedStudents[0] && (
                  <div className="rounded-2xl border border-amber-400/80 bg-amber-950/25 p-5 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-amber-400 text-black font-bold text-xl sm:text-2xl font-mono-tabular flex items-center justify-center shrink-0">
                        #1
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-amber-300">
                          Up Next in Line
                        </div>
                        <div className="text-2xl sm:text-3xl font-bold text-white truncate">
                          {queuedStudents[0].name}
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5 mt-1">
                          <PassTicketIcons
                            passesUsed={queuedStudents[0].passesUsed}
                            maxPasses={maxPasses}
                            size="sm"
                          />
                          <span className="text-xs sm:text-sm font-mono-tabular font-semibold text-slate-400">
                            {Math.max(0, maxPasses - queuedStudents[0].passesUsed)}/{maxPasses} left
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      {canSendNext && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runAction(() => onIssuePass(queuedStudents[0], selectedDestination))
                          }
                          className="min-h-[48px] px-5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-bold text-base rounded-xl flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-5 h-5 shrink-0" />
                          Go Now · {selectedDestMeta.shortLabel}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runAction(() => onRemoveFromQueue(queuedStudents[0].id))}
                        className="w-11 h-11 bg-slate-800 hover:bg-rose-950 disabled:opacity-40 text-slate-300 hover:text-rose-300 rounded-xl flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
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
                            <span className="w-10 h-10 rounded-xl bg-slate-800 text-slate-200 font-bold text-base font-mono-tabular flex items-center justify-center shrink-0">
                              #{pos}
                            </span>
                            <div className="min-w-0">
                              <span className="text-lg font-bold text-white truncate block">
                                {st.name}
                              </span>
                              <div className="flex items-center gap-2 mt-0.5">
                                <PassTicketIcons
                                  passesUsed={st.passesUsed}
                                  maxPasses={maxPasses}
                                  size="xs"
                                />
                                <span className="text-xs font-mono-tabular text-slate-400">
                                  {Math.max(0, maxPasses - st.passesUsed)}/{maxPasses}
                                </span>
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void runAction(() => onMoveQueueUp(st.id))}
                              className="w-10 h-10 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 hover:text-amber-300 rounded-xl flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                              title={`Move ${st.name} up`}
                              aria-label={`Move ${st.name} up`}
                            >
                              <ArrowUp className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void runAction(() => onRemoveFromQueue(st.id))}
                              className="w-10 h-10 bg-slate-800 hover:bg-rose-950 disabled:opacity-40 text-slate-400 hover:text-rose-300 rounded-xl flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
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

        {/* RIGHT SIDEBAR: CLASSROOM STOPLIGHT */}
        <aside className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col gap-4 min-h-[420px] lg:min-h-0">
          <div className="flex items-center justify-between px-1 shrink-0">
            <div>
              <h3 className="text-base font-bold text-white">
                Pass Stoplight
              </h3>
              <p className="text-sm text-slate-400">
                Tap a light to update status
              </p>
            </div>
            <span
              className={`px-3 py-1 rounded-lg text-xs font-bold ${STOPLIGHT_STYLES[stoplight].badge}`}
            >
              {PASS_STOPLIGHT_OPTIONS.find((o) => o.id === stoplight)?.colorName}
            </span>
          </div>

          <div className="flex-1 flex flex-col justify-between gap-3.5 min-h-0">
            {PASS_STOPLIGHT_OPTIONS.map((opt) => {
              const isActive = stoplight === opt.id;
              const style = STOPLIGHT_STYLES[opt.id];

              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => void onUpdatePassStoplight(opt.id)}
                  aria-pressed={isActive}
                  className={`flex-1 min-h-0 rounded-2xl border px-5 py-4 flex items-center gap-4 text-left transition-colors cursor-pointer ${
                    isActive ? style.activeCard : style.inactiveCard
                  }`}
                >
                  <div
                    className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full border-4 shrink-0 flex items-center justify-center transition-colors ${
                      isActive ? style.activeLamp : style.inactiveLamp
                    }`}
                  >
                    {isActive && <span className="w-4 h-4 rounded-full bg-white/85" />}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-xs font-bold text-slate-400">
                      {opt.colorName}
                    </div>
                    <div
                      className={`text-xl sm:text-2xl font-bold leading-tight ${
                        isActive ? style.activeTitle : 'text-slate-200'
                      }`}
                    >
                      {opt.ruleTitle}
                    </div>
                    <p
                      className={`text-sm leading-snug ${
                        isActive ? style.activeDesc : 'text-slate-400'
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
