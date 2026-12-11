import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Ban,
  CheckCircle2,
  ChevronDown,
  Clock,
  History,
  ListOrdered,
  Lock,
  Mail,
  Maximize2,
  Minus,
  MoreHorizontal,
  PictureInPicture2,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Ticket,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  MAX_QUARTER_PASSES,
  PASS_DESTINATIONS,
  PASS_STOPLIGHT_OPTIONS,
  type ClassSectionDoc,
  type PassDestination,
  type PassLogDoc,
  type PassStoplightStatus,
  type StudentDoc,
} from '../types/classroom';
import { type DeadZoneStatus, formatCountdownMMSS } from '../lib/bellSchedule';
import { formatDurationExact, PassHistoryTab } from './PassHistoryTab';
import { PassTicketIcons } from './PassTicketIcons';
import type { StudentHistoryTarget } from './StudentHistoryModal';

interface HallPassesTabProps {
  section: ClassSectionDoc | undefined;
  students: StudentDoc[];
  passLogs: PassLogDoc[];
  maxPasses?: number;
  maxConcurrentPasses?: number;
  warnPassAlertMinutes?: number;
  longPassAlertMinutes?: number;
  exemptDestinations?: PassDestination[];
  deadZone?: DeadZoneStatus;
  onIssuePass: (student: StudentDoc, destination: PassDestination) => Promise<void>;
  onReturnStudent: (student: StudentDoc) => Promise<void>;
  onAdjustPassCount: (student: StudentDoc, delta: number) => Promise<void>;
  onAddToQueue: (studentId: string) => Promise<void>;
  onRemoveFromQueue: (studentId: string) => Promise<void>;
  onMoveQueueUp: (studentId: string) => Promise<void>;
  onClearQueue: () => Promise<void>;
  onOpenPassPopout: () => void;
  onOpenFullScreenPass: () => void;
  onUpdatePassStoplight: (status: PassStoplightStatus) => Promise<void>;
  onOpenResetModal: () => void;
  onOpenStudentHistory: (student: StudentDoc) => void;
  onOpenStudentHistoryTarget: (target: StudentHistoryTarget) => void;
  onEditLog: (log: PassLogDoc) => void;
  onDeleteLog: (log: PassLogDoc) => void;
  onOpenClearHistory: () => void;
  onOpenReferralEmail?: (ctx?: {
    studentId?: string;
    studentName?: string;
    defaultOccurrence?: number;
  }) => void;
}

function formatLogDateTime(log: PassLogDoc): string {
  const ms =
    log.action === 'issued' && typeof log.takenAt === 'number' && log.takenAt > 0
      ? log.takenAt
      : log.action === 'returned' && typeof log.returnedAt === 'number' && log.returnedAt > 0
      ? log.returnedAt
      : log.createdAt && typeof log.createdAt === 'object' && 'toMillis' in log.createdAt
      ? (log.createdAt as { toMillis: () => number }).toMillis()
      : Date.now();
  return new Date(ms).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const HallPassesTab: React.FC<HallPassesTabProps> = ({
  section,
  students,
  passLogs,
  maxPasses = MAX_QUARTER_PASSES,
  maxConcurrentPasses = 1,
  warnPassAlertMinutes = 5,
  longPassAlertMinutes = 8,
  exemptDestinations = ['Nurse', 'Counselor'],
  deadZone,
  onIssuePass,
  onReturnStudent,
  onAdjustPassCount,
  onAddToQueue,
  onRemoveFromQueue,
  onMoveQueueUp,
  onClearQueue,
  onOpenPassPopout,
  onOpenFullScreenPass,
  onUpdatePassStoplight,
  onOpenResetModal,
  onOpenStudentHistory,
  onOpenStudentHistoryTarget,
  onEditLog,
  onDeleteLog,
  onOpenClearHistory,
  onOpenReferralEmail,
}) => {
  const [subView, setSubView] = useState<'live' | 'history'>('live');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDestination, setSelectedDestination] = useState<PassDestination>('Restroom');
  const [deadZoneOverride, setDeadZoneOverride] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showAllLogs, setShowAllLogs] = useState(false);
  const [queuePickerId, setQueuePickerId] = useState('');
  const [busy, setBusy] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  const runAction = async (fn: () => Promise<void>): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    try {
      await fn();
      return true;
    } catch {
      return false;
    } finally {
      setBusy(false);
    }
  };

  const currentlyOut = useMemo(
    () =>
      students
        .filter((st) => st.outTimestamp > 0)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [students]
  );

  const shouldTickLiveClock =
    currentlyOut.length > 0 || Boolean(deadZone?.locked);

  useEffect(() => {
    if (!shouldTickLiveClock) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [shouldTickLiveClock]);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [moreMenuOpen]);

  const exemptSet = useMemo(() => new Set(exemptDestinations), [exemptDestinations]);
  const isSelectedExempt = exemptSet.has(selectedDestination);
  const stoplightStatus: PassStoplightStatus = section?.passStoplight || 'green';
  const activeStoplightOption = PASS_STOPLIGHT_OPTIONS.find((o) => o.id === stoplightStatus);
  const isDeadZoneLocked = Boolean(deadZone?.locked) && !deadZoneOverride && !isSelectedExempt;

  const queryText = searchQuery.trim().toLowerCase();
  const sortedRoster = useMemo(
    () => [...students].sort((a, b) => a.name.localeCompare(b.name)),
    [students]
  );
  const studentMap = useMemo(
    () => new Map(students.map((s) => [s.id, s])),
    [students]
  );
  const filteredRoster = sortedRoster.filter((st) =>
    st.name.toLowerCase().includes(queryText)
  );
  const atOutLimit =
    maxConcurrentPasses > 0 && currentlyOut.length >= maxConcurrentPasses;
  const limitSummaryText =
    maxConcurrentPasses === 0
      ? 'Unlimited out'
      : maxConcurrentPasses === 1
      ? '1 student out at a time'
      : `Up to ${maxConcurrentPasses} out at a time`;

  const queuedStudents = useMemo(
    () =>
      (section?.passQueue || [])
        .map((id) => studentMap.get(id))
        .filter((st): st is StudentDoc => Boolean(st && st.outTimestamp <= 0)),
    [section?.passQueue, studentMap]
  );
  const queuedIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    queuedStudents.forEach((st, idx) => map.set(st.id, idx));
    return map;
  }, [queuedStudents]);

  const eligibleToQueue = useMemo(
    () =>
      sortedRoster.filter(
        (st) =>
          st.outTimestamp <= 0 &&
          !queuedIndexMap.has(st.id) &&
          st.passesUsed < maxPasses
      ),
    [sortedRoster, queuedIndexMap, maxPasses]
  );

  useEffect(() => {
    if (
      queuePickerId &&
      !eligibleToQueue.some((st) => st.id === queuePickerId)
    ) {
      setQueuePickerId('');
    }
  }, [eligibleToQueue, queuePickerId]);

  const visibleLogs = showAllLogs
    ? passLogs
    : passLogs.filter((l) => !section || l.sectionId === section.id);

  return (
    <section className="space-y-6">
      {/* Top Toolbar: Sub-view switcher + Primary Full Screen CTA */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <div
            role="tablist"
            aria-label="Hall pass views"
            className="inline-flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-xl"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'live'}
              onClick={() => setSubView('live')}
              className={`min-h-[40px] px-4 rounded-lg font-bold text-sm flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subView === 'live'
                  ? 'bg-amber-400 text-black'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <span>Live Passes</span>
              {currentlyOut.length > 0 && (
                <span className="font-mono-tabular text-xs font-bold opacity-85">
                  ({currentlyOut.length} out)
                </span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'history'}
              onClick={() => setSubView('history')}
              className={`min-h-[40px] px-4 rounded-lg font-bold text-sm flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subView === 'history'
                  ? 'bg-amber-400 text-black'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <History className="w-4 h-4 shrink-0" />
              <span>Pass History</span>
              <span className="font-mono-tabular text-xs opacity-80">
                ({passLogs.length})
              </span>
            </button>
          </div>

          <p className="hidden md:block text-sm text-slate-400 tabular-nums">
            {limitSummaryText} · {maxPasses} passes/quarter · Alerts at {warnPassAlertMinutes}m &amp; {longPassAlertMinutes}m
          </p>
        </div>

        {subView === 'live' && (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenFullScreenPass}
              className="min-h-[44px] px-5 py-2.5 bg-amber-400 hover:bg-amber-300 text-black font-bold text-sm rounded-xl flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              title="Open student-friendly Full Screen Hall Pass and Stoplight display"
            >
              <Maximize2 className="w-4 h-4 shrink-0" />
              Full Screen Passes
            </button>

            <div className="relative" ref={moreMenuRef}>
              <button
                type="button"
                onClick={() => setMoreMenuOpen((prev) => !prev)}
                aria-expanded={moreMenuOpen}
                aria-haspopup="menu"
                aria-label="More hall pass actions"
                className="min-h-[44px] px-3.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 font-semibold text-sm rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <MoreHorizontal className="w-4 h-4 shrink-0" />
                <span>More</span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 transition-transform ${
                    moreMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {moreMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-60 bg-slate-900 border border-slate-700 rounded-xl shadow-xl py-1.5 z-40"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onOpenPassPopout();
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm font-medium text-slate-200 hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    <PictureInPicture2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    Pop Out Kiosk Window
                  </button>
                  {onOpenReferralEmail && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onOpenReferralEmail();
                      }}
                      className="w-full px-4 py-2.5 text-left text-sm font-medium text-slate-200 hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Mail className="w-4 h-4 text-amber-400 shrink-0" />
                      Referrals &amp; Emails
                    </button>
                  )}
                  <div className="my-1 border-t border-slate-800" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onOpenResetModal();
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm font-medium text-rose-400 hover:bg-rose-950/50 flex items-center gap-2.5 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4 shrink-0" />
                    Reset Quarter Passes
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {subView === 'history' ? (
        <PassHistoryTab
          section={section}
          students={students}
          passLogs={passLogs}
          maxPasses={maxPasses}
          longPassAlertMinutes={longPassAlertMinutes}
          onReturnStudent={onReturnStudent}
          onOpenStudentHistory={onOpenStudentHistoryTarget}
          onEditLog={onEditLog}
          onDeleteLog={onDeleteLog}
          onOpenClearHistory={onOpenClearHistory}
          onOpenReferralEmail={onOpenReferralEmail}
        />
      ) : (
        <>
          {/* Quick Controls: Search, Destination & Stoplight */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              {/* Destination Selector */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-slate-300 mr-1">
                  Destination:
                </span>
                {PASS_DESTINATIONS.map((dest) => {
                  const active = selectedDestination === dest.id;
                  return (
                    <button
                      key={dest.id}
                      type="button"
                      onClick={() => setSelectedDestination(dest.id)}
                      aria-pressed={active}
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl text-sm font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-amber-400 text-black border-amber-300 font-bold'
                          : 'bg-slate-950 hover:bg-slate-800 text-slate-200 border-slate-800'
                      }`}
                    >
                      {dest.label}
                    </button>
                  );
                })}
                {isSelectedExempt && (
                  <span className="text-xs font-semibold text-emerald-400 inline-flex items-center gap-1.5 ml-1">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    Does not use a pass ticket
                  </span>
                )}
              </div>

              {/* Search Input */}
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Find student..."
                  aria-label="Filter students in hall passes"
                  className="w-full min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-9 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-white rounded-lg cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Stoplight Row */}
            <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-slate-300 mr-1">
                  Stoplight:
                </span>
                {[...PASS_STOPLIGHT_OPTIONS].reverse().map((opt) => {
                  const active = stoplightStatus === opt.id;
                  const dotClass =
                    opt.id === 'green'
                      ? 'bg-emerald-400'
                      : opt.id === 'yellow'
                      ? 'bg-amber-400'
                      : 'bg-rose-500';
                  const activeBtnClass =
                    opt.id === 'green'
                      ? 'bg-emerald-950/80 text-emerald-200 border-emerald-400'
                      : opt.id === 'yellow'
                      ? 'bg-amber-950/80 text-amber-200 border-amber-400'
                      : 'bg-rose-950/80 text-rose-200 border-rose-500';
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={busy}
                      onClick={() => void runAction(() => onUpdatePassStoplight(opt.id))}
                      aria-pressed={active}
                      className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-sm font-semibold border flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer disabled:cursor-wait ${
                        active
                          ? activeBtnClass
                          : 'bg-slate-950 hover:bg-slate-800 text-slate-300 border-slate-800'
                      }`}
                    >
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotClass}`} />
                      <span>{opt.ruleTitle}</span>
                    </button>
                  );
                })}
              </div>

              {activeStoplightOption && (
                <p className="text-sm text-slate-400">
                  {activeStoplightOption.ruleDescription}
                </p>
              )}
            </div>
          </div>

          {/* Bell-Schedule Dead Zone Lockout Banner */}
          {deadZone?.locked && (
            <div
              className={`rounded-2xl p-5 border flex flex-wrap items-center justify-between gap-4 ${
                deadZoneOverride
                  ? 'bg-slate-900 border-amber-500/60'
                  : 'bg-rose-950/40 border-rose-500/80'
              }`}
            >
              <div className="flex items-center gap-3.5">
                <div
                  className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                    deadZoneOverride
                      ? 'bg-amber-400/20 text-amber-300'
                      : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {deadZoneOverride ? (
                    <Unlock className="w-5 h-5" />
                  ) : (
                    <Lock className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h3 className="font-bold text-base text-white flex flex-wrap items-center gap-2">
                    <span>
                      {deadZoneOverride
                        ? 'Dead Zone Lockout Overridden'
                        : `Hallway Dead Zone Active — ${deadZone.reason}`}
                    </span>
                    <span className="font-mono-tabular text-sm text-amber-300 font-semibold">
                      · Unlocks in {formatCountdownMMSS(deadZone.unlockCountdownSeconds)}
                    </span>
                  </h3>
                  <p className="text-sm text-slate-300 mt-0.5">
                    {deadZone.windowLabel}. Standard passes are paused (Nurse and Counselor remain available).
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setDeadZoneOverride((v) => !v)}
                className={`min-h-[42px] px-4 py-2 rounded-xl font-bold text-sm cursor-pointer transition-colors whitespace-nowrap ${
                  deadZoneOverride
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-100'
                    : 'bg-amber-400 hover:bg-amber-300 text-black'
                }`}
              >
                {deadZoneOverride ? 'Re-Enable Lockout' : 'Teacher Override'}
              </button>
            </div>
          )}

          {/* Currently Out Strip */}
          {currentlyOut.length > 0 && (
            <div className="bg-amber-950/25 border border-amber-500/60 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-base text-amber-200">
                  Currently Out of Class
                </h3>
                <span className="font-mono-tabular text-sm font-semibold text-amber-300">
                  {maxConcurrentPasses === 0
                    ? `${currentlyOut.length} out`
                    : `${currentlyOut.length} of ${maxConcurrentPasses} slots used`}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {currentlyOut.map((st) => {
                  const elapsedSeconds = Math.max(0, Math.floor((nowMs - st.outTimestamp) / 1000));
                  const isCritical = elapsedSeconds >= longPassAlertMinutes * 60;
                  const isWarning = !isCritical && elapsedSeconds >= warnPassAlertMinutes * 60;
                  const destLabel = st.activeDestination || 'Restroom';

                  return (
                    <div
                      key={st.id}
                      className={`bg-slate-900 border rounded-2xl p-4 flex items-center justify-between gap-3 ${
                        isCritical
                          ? 'border-rose-500 bg-rose-950/35'
                          : isWarning
                          ? 'border-amber-400 bg-amber-950/25'
                          : 'border-slate-700'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-base text-white truncate">
                          {st.name}
                        </div>
                        <div
                          className={`text-sm font-semibold font-mono-tabular flex items-center gap-1.5 mt-1 ${
                            isCritical
                              ? 'text-rose-400'
                              : isWarning
                              ? 'text-amber-300'
                              : 'text-emerald-400'
                          }`}
                        >
                          {isCritical ? (
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                          ) : (
                            <Clock className="w-4 h-4 shrink-0" />
                          )}
                          <span>
                            {destLabel} ·{' '}
                            {isCritical ? 'Overdue ' : isWarning ? 'Check soon · ' : ''}
                            {formatDurationExact(elapsedSeconds)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenStudentHistory(st)}
                          className="w-10 h-10 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-amber-300 rounded-xl flex items-center justify-center cursor-pointer transition-colors"
                          title={`View pass history for ${st.name}`}
                          aria-label={`View pass history for ${st.name}`}
                        >
                          <History className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void runAction(() => onReturnStudent(st))}
                          className="min-h-[40px] px-4 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-bold text-sm rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          Return
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Restroom Line ("Who's Next") */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-base text-white flex items-center gap-2">
                  <ListOrdered className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Restroom Line ({queuedStudents.length})</span>
                </h3>
                {!atOutLimit && queuedStudents[0] && (
                  <p className="text-sm font-medium text-emerald-400 mt-0.5">
                    Slot ready for {queuedStudents[0].name}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={queuePickerId || (eligibleToQueue[0]?.id ?? '')}
                  onChange={(e) => setQueuePickerId(e.target.value)}
                  disabled={eligibleToQueue.length === 0}
                  aria-label="Select student to add to restroom line"
                  className="min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-45"
                >
                  {eligibleToQueue.length === 0 ? (
                    <option value="">No eligible students left</option>
                  ) : (
                    eligibleToQueue.map((st) => {
                      const left = Math.max(0, maxPasses - st.passesUsed);
                      return (
                        <option key={st.id} value={st.id}>
                          {st.name} ({left}/{maxPasses} left)
                        </option>
                      );
                    })
                  )}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const targetId = queuePickerId || eligibleToQueue[0]?.id;
                    if (targetId) {
                      void runAction(() => onAddToQueue(targetId)).then((ok) => {
                        if (ok) setQueuePickerId('');
                      });
                    }
                  }}
                  disabled={busy || eligibleToQueue.length === 0}
                  className="min-h-[42px] px-4 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-amber-300 font-bold text-sm rounded-xl flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  Add to Line
                </button>
                {queuedStudents.length > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runAction(() => onClearQueue())}
                    className="min-h-[42px] px-3.5 bg-slate-950 hover:bg-slate-800 disabled:opacity-40 text-slate-300 hover:text-rose-300 border border-slate-800 text-sm font-semibold rounded-xl cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    Clear Line
                  </button>
                )}
              </div>
            </div>

            {queuedStudents.length > 0 && (
              <div className="flex flex-wrap gap-2.5">
                {queuedStudents.map((st, idx) => (
                  <div
                    key={st.id}
                    className={`flex items-center gap-2.5 px-3.5 py-2 rounded-xl border text-sm ${
                      idx === 0
                        ? 'bg-amber-950/30 border-amber-400/70'
                        : 'bg-slate-950 border-slate-800'
                    }`}
                  >
                    <span
                      className={`font-bold font-mono-tabular ${
                        idx === 0 ? 'text-amber-300' : 'text-slate-400'
                      }`}
                    >
                      #{idx + 1}
                    </span>
                    <span className="font-bold text-white">{st.name}</span>

                    {!atOutLimit &&
                      idx === 0 &&
                      !isDeadZoneLocked &&
                      (st.passesUsed < maxPasses || isSelectedExempt) && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runAction(() => onIssuePass(st, selectedDestination))
                          }
                          className="min-h-[34px] px-3 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-bold text-xs rounded-lg cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                        >
                          Send Next
                        </button>
                      )}
                    {idx > 0 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runAction(() => onMoveQueueUp(st.id))}
                        className="w-8 h-8 flex items-center justify-center rounded-lg bg-slate-800 text-slate-300 hover:text-amber-300 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                        title={`Move ${st.name} up`}
                        aria-label={`Move ${st.name} up`}
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runAction(() => onRemoveFromQueue(st.id))}
                      className="w-8 h-8 flex items-center justify-center rounded-lg bg-slate-800 text-slate-400 hover:text-rose-400 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                      title={`Remove ${st.name} from line`}
                      aria-label={`Remove ${st.name} from line`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Spacious Student Pass Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredRoster.length === 0 ? (
              <div className="col-span-full py-12 text-center bg-slate-900 border border-slate-800 rounded-2xl text-slate-400 text-sm">
                No matching students found in {section?.name || 'this period'}.
              </div>
            ) : (
              filteredRoster.map((st) => {
                const passesRemaining = Math.max(0, maxPasses - st.passesUsed);
                const isMax = passesRemaining <= 0;
                const isOut = st.outTimestamp > 0;
                const elapsedSeconds = isOut
                  ? Math.max(0, Math.floor((nowMs - st.outTimestamp) / 1000))
                  : 0;
                const isCritical = isOut && elapsedSeconds >= longPassAlertMinutes * 60;
                const queueIndex = queuedIndexMap.get(st.id);
                const isInLine = typeof queueIndex === 'number';
                const canExemptOverrideMax = isSelectedExempt && !isOut;

                return (
                  <div
                    key={st.id}
                    className={`bg-slate-900 border rounded-2xl p-4 flex flex-col justify-between gap-4 transition-colors ${
                      isCritical
                        ? 'border-rose-500 bg-rose-950/20'
                        : isOut
                        ? 'border-amber-400 bg-amber-950/15'
                        : isMax
                        ? 'border-rose-500/50 bg-rose-950/10'
                        : isInLine
                        ? 'border-sky-500/60 bg-sky-950/15'
                        : 'border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    {/* Header: Name & History */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div
                          className="font-bold text-base text-white truncate"
                          title={st.name}
                        >
                          {st.name}
                        </div>
                        <div
                          className={`text-sm font-mono-tabular mt-0.5 ${
                            isMax ? 'text-rose-400 font-semibold' : 'text-slate-400'
                          }`}
                        >
                          {passesRemaining === 0
                            ? '0 passes left'
                            : `${passesRemaining} of ${maxPasses} left`}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onOpenStudentHistory(st)}
                        className="w-9 h-9 bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-amber-300 rounded-xl flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                        title={`View pass history for ${st.name}`}
                        aria-label={`View pass history for ${st.name}`}
                      >
                        <History className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Controls: Visual Pass Tickets, Steppers & Primary Action */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <PassTicketIcons
                          passesUsed={st.passesUsed}
                          maxPasses={maxPasses}
                          size="sm"
                        />
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void runAction(() => onAdjustPassCount(st, 1))}
                            disabled={busy || passesRemaining <= 0}
                            className="w-9 h-9 bg-slate-950 hover:bg-slate-800 border border-slate-800 disabled:opacity-35 text-slate-200 hover:text-amber-300 rounded-xl flex items-center justify-center cursor-pointer disabled:cursor-not-allowed transition-colors"
                            title="Use 1 pass"
                            aria-label={`Remove 1 pass for ${st.name}`}
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void runAction(() => onAdjustPassCount(st, -1))}
                            disabled={busy || passesRemaining >= maxPasses}
                            className="w-9 h-9 bg-slate-950 hover:bg-slate-800 border border-slate-800 disabled:opacity-35 text-slate-200 hover:text-amber-300 rounded-xl flex items-center justify-center cursor-pointer disabled:cursor-not-allowed transition-colors"
                            title="Restore 1 pass"
                            aria-label={`Restore 1 pass for ${st.name}`}
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {isOut ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void runAction(() => onReturnStudent(st))}
                          className="w-full min-h-[44px] px-4 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-bold text-sm rounded-xl flex items-center justify-center gap-2 font-mono-tabular cursor-pointer disabled:cursor-not-allowed"
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>Return · {formatDurationExact(elapsedSeconds)}</span>
                        </button>
                      ) : isMax && !canExemptOverrideMax ? (
                        <button
                          type="button"
                          disabled
                          className="w-full min-h-[44px] px-4 bg-rose-950/60 text-rose-300 border border-rose-500/40 font-semibold text-sm rounded-xl flex items-center justify-center gap-2 cursor-not-allowed"
                        >
                          <Ban className="w-4 h-4 shrink-0" />
                          <span>Limit Reached</span>
                        </button>
                      ) : isDeadZoneLocked ? (
                        <button
                          type="button"
                          disabled
                          className="w-full min-h-[44px] px-4 bg-slate-800 text-rose-300 font-semibold text-sm rounded-xl flex items-center justify-center gap-2 cursor-not-allowed font-mono-tabular"
                          title="Locked during bell-schedule dead zone"
                        >
                          <Lock className="w-4 h-4 shrink-0" />
                          <span>
                            Locked · {formatCountdownMMSS(deadZone?.unlockCountdownSeconds || 0)}
                          </span>
                        </button>
                      ) : atOutLimit ? (
                        isInLine ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void runAction(() => onRemoveFromQueue(st.id))}
                            className="w-full min-h-[44px] px-4 bg-sky-950/70 hover:bg-rose-950/60 disabled:opacity-40 text-sky-200 hover:text-rose-300 border border-sky-500/50 font-bold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
                            title="Click to remove from restroom line"
                          >
                            <ListOrdered className="w-4 h-4 shrink-0" />
                            <span>In Line (#{queueIndex! + 1})</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void runAction(() => onAddToQueue(st.id))}
                            className="w-full min-h-[44px] px-4 bg-slate-800 hover:bg-amber-400 hover:text-black disabled:opacity-40 text-amber-300 font-bold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
                            title={`Max ${maxConcurrentPasses} out at a time — add to restroom line`}
                          >
                            <ListOrdered className="w-4 h-4 shrink-0" />
                            <span>Add to Line</span>
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runAction(() => onIssuePass(st, selectedDestination))
                          }
                          className="w-full min-h-[44px] px-4 bg-slate-800 hover:bg-amber-400 hover:text-black disabled:opacity-40 text-amber-300 font-bold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
                        >
                          <Ticket className="w-4 h-4 shrink-0" />
                          <span className="truncate">
                            {isInLine
                              ? `Go (#${queueIndex! + 1}) · ${selectedDestination}`
                              : `Send · ${selectedDestination}`}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Calm Recent Activity Log */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-bold text-base text-white flex items-center gap-2">
                <History className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Recent Pass Activity</span>
              </h3>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="inline-flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-xl text-xs">
                  <button
                    type="button"
                    onClick={() => setShowAllLogs(false)}
                    className={`min-h-[34px] px-3 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      !showAllLogs
                        ? 'bg-amber-400 text-black font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    This Period
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAllLogs(true)}
                    className={`min-h-[34px] px-3 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      showAllLogs
                        ? 'bg-amber-400 text-black font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    All Periods
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setSubView('history')}
                  className="min-h-[40px] px-3.5 bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm rounded-xl whitespace-nowrap cursor-pointer transition-colors"
                >
                  View Full History
                </button>
              </div>
            </div>

            {visibleLogs.length === 0 ? (
              <p className="text-sm text-slate-400 py-6 text-center">
                No hall pass events recorded yet. Issued and returned passes appear here automatically.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-3 pr-3 font-semibold">Student</th>
                      <th className="py-3 px-3 font-semibold">Period</th>
                      <th className="py-3 px-3 font-semibold">Destination</th>
                      <th className="py-3 px-3 font-semibold">Action &amp; Duration</th>
                      <th className="py-3 px-3 font-semibold text-right">Left</th>
                      <th className="py-3 pl-3 font-semibold text-right">Date &amp; Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {visibleLogs.slice(0, 20).map((log) => {
                      const secs =
                        typeof log.durationSeconds === 'number'
                          ? log.durationSeconds
                          : log.durationMinutes * 60;
                      const passesLeftAfter = Math.max(0, maxPasses - log.passesUsedAfter);
                      return (
                        <tr key={log.id} className="hover:bg-slate-950/50">
                          <td className="py-3 pr-3 font-semibold text-white whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                const match = students.find((s) => s.id === log.studentId);
                                if (match) {
                                  onOpenStudentHistory(match);
                                } else if (log.studentId && log.studentId !== 'ALL') {
                                  onOpenStudentHistoryTarget({
                                    id: log.studentId,
                                    name: log.studentName,
                                    sectionId: log.sectionId,
                                    sectionName: log.sectionName,
                                    passesUsed: log.passesUsedAfter,
                                  });
                                } else {
                                  setSubView('history');
                                }
                              }}
                              className="hover:text-amber-300 hover:underline cursor-pointer text-left"
                              title={`View pass history for ${log.studentName}`}
                            >
                              {log.studentName}
                            </button>
                          </td>
                          <td className="py-3 px-3 text-slate-400 whitespace-nowrap">
                            {log.sectionName}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap text-slate-200">
                            {log.destination || 'Restroom'}
                            {log.quotaExempt && (
                              <span className="ml-1.5 text-xs text-emerald-400">
                                (No ticket)
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`font-semibold ${
                                log.action === 'issued'
                                  ? 'text-amber-300'
                                  : log.action === 'returned'
                                  ? 'text-emerald-400'
                                  : log.action === 'reset'
                                  ? 'text-rose-400'
                                  : 'text-slate-300'
                              }`}
                            >
                              {log.action === 'issued' && 'Issued pass'}
                              {log.action === 'returned' &&
                                `Returned (${formatDurationExact(secs)})`}
                              {log.action === 'adjusted' && 'Adjusted count'}
                              {log.action === 'reset' && 'Quarter reset'}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-mono-tabular text-slate-200 whitespace-nowrap">
                            {passesLeftAfter}/{maxPasses}
                          </td>
                          <td className="py-3 pl-3 text-right font-mono-tabular text-slate-400 whitespace-nowrap">
                            {formatLogDateTime(log)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
};
