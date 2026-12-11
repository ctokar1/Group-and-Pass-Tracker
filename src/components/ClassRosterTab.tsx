import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  ChevronDown,
  FileText,
  FileUp,
  History,
  IdCard,
  Mail,
  MoreHorizontal,
  Pencil,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  UserCog,
  UserPlus,
  X,
  XSquare,
} from 'lucide-react';
import {
  LIMITS,
  MAX_QUARTER_PASSES,
  type AttendanceStatus,
  type ClassSectionDoc,
  type StudentDoc,
} from '../types/classroom';
import { parseSmartRosterInput } from '../lib/bellSchedule';

interface ClassRosterTabProps {
  section: ClassSectionDoc | undefined;
  students: StudentDoc[];
  maxPasses?: number;
  onAddStudent: (name: string, badgeCode?: string) => Promise<void>;
  onBulkImport: (entries: Array<{ name: string; badgeCode?: string }>) => Promise<void>;
  onSetAttendanceStatus: (studentId: string, status: AttendanceStatus) => Promise<void>;
  onDropTardyIntoSeat: (studentId: string) => Promise<void>;
  onRenameStudent: (studentId: string, newName: string) => Promise<void>;
  onUpdateBadgeCode: (studentId: string, badgeCode: string) => Promise<void>;
  onMarkAllAttendance: (present: boolean) => Promise<void>;
  onDeleteStudent: (studentId: string) => Promise<void>;
  onOpenStudentHistory: (student: StudentDoc) => void;
  onOpenStudentInfo: (student: StudentDoc) => void;
  onOpenReportUpload: () => void;
  onOpenReferralEmail?: (student?: StudentDoc) => void;
}

export const ClassRosterTab: React.FC<ClassRosterTabProps> = ({
  section,
  students,
  maxPasses = MAX_QUARTER_PASSES,
  onAddStudent,
  onBulkImport,
  onSetAttendanceStatus,
  onDropTardyIntoSeat,
  onRenameStudent,
  onUpdateBadgeCode,
  onMarkAllAttendance,
  onDeleteStudent,
  onOpenStudentHistory,
  onOpenStudentInfo,
  onOpenReportUpload,
  onOpenReferralEmail,
}) => {
  const [addMode, setAddMode] = useState<'single' | 'paste'>('single');
  const [newStudentName, setNewStudentName] = useState('');
  const [newBadgeCode, setNewBadgeCode] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [rosterSearch, setRosterSearch] = useState('');
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);

  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [savingName, setSavingName] = useState(false);

  const [editingBadgeId, setEditingBadgeId] = useState<string | null>(null);
  const [badgeDraft, setBadgeDraft] = useState('');
  const [savingBadge, setSavingBadge] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const actionsMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        actionsMenuOpen &&
        actionsMenuRef.current &&
        target &&
        !actionsMenuRef.current.contains(target)
      ) {
        setActionsMenuOpen(false);
      }
      if (openRowMenuId && target && !target.closest('[data-roster-row-menu]')) {
        setOpenRowMenuId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActionsMenuOpen(false);
        setOpenRowMenuId(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [actionsMenuOpen, openRowMenuId]);

  const parsedCandidates = useMemo(
    () => (bulkText.trim() ? parseSmartRosterInput(bulkText, students) : []),
    [bulkText, students]
  );
  const readyCandidates = useMemo(
    () => parsedCandidates.filter((c) => !c.isDuplicate),
    [parsedCandidates]
  );

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newStudentName.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      await onAddStudent(trimmed, newBadgeCode.trim());
      setNewStudentName('');
      setNewBadgeCode('');
    } catch {
      // toast surfaced by parent
    } finally {
      setSubmitting(false);
    }
  };

  const handleBulkSubmit = async () => {
    if (readyCandidates.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      await onBulkImport(
        readyCandidates.map((c) => ({ name: c.name, badgeCode: c.badgeCode }))
      );
      setBulkText('');
    } catch {
      // toast surfaced by parent
    } finally {
      setSubmitting(false);
    }
  };

  const sortedStudents = useMemo(
    () => [...students].sort((a, b) => a.name.localeCompare(b.name)),
    [students]
  );

  const filteredStudents = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    if (!q) return sortedStudents;
    return sortedStudents.filter(
      (st) =>
        st.name.toLowerCase().includes(q) ||
        (st.badgeCode && st.badgeCode.toLowerCase().includes(q)) ||
        (st.stateId && st.stateId.toLowerCase().includes(q))
    );
  }, [sortedStudents, rosterSearch]);

  const presentCount = students.filter((s) => s.present).length;
  const tardyCount = students.filter((s) => s.attendanceStatus === 'tardy').length;
  const groups = section?.groups || [];
  const seatedIds = useMemo(
    () => new Set(groups.flatMap((g) => g.studentIds)),
    [groups]
  );

  const getStatus = (st: StudentDoc): AttendanceStatus => {
    if (st.attendanceStatus === 'tardy') return 'tardy';
    if (st.attendanceStatus === 'absent' || !st.present) return 'absent';
    return 'present';
  };

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Unified Add / Import Panel */}
      <div className="lg:col-span-4 bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5">
        <div
          role="tablist"
          aria-label="Add students method"
          className="grid grid-cols-2 p-1 bg-slate-950 border border-slate-800 rounded-xl gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={addMode === 'single'}
            onClick={() => setAddMode('single')}
            className={`min-h-[40px] px-3 rounded-lg text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
              addMode === 'single'
                ? 'bg-amber-400 text-black'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <UserPlus className="w-4 h-4 shrink-0" />
            Quick Add
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={addMode === 'paste'}
            onClick={() => setAddMode('paste')}
            className={`min-h-[40px] px-3 rounded-lg text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
              addMode === 'paste'
                ? 'bg-amber-400 text-black'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <FileText className="w-4 h-4 shrink-0" />
            SIS Paste
          </button>
        </div>

        {addMode === 'single' ? (
          <form onSubmit={handleAddSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="roster-new-student-name"
                className="block text-sm font-semibold text-slate-200 mb-1.5"
              >
                Student Name
              </label>
              <input
                id="roster-new-student-name"
                type="text"
                value={newStudentName}
                onChange={(e) => setNewStudentName(e.target.value)}
                maxLength={LIMITS.STUDENT_NAME_MAX}
                placeholder="First and last name..."
                className="w-full min-h-[44px] bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm font-medium text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            <div>
              <label
                htmlFor="roster-new-student-badge"
                className="block text-sm font-semibold text-slate-200 mb-1.5"
              >
                Badge or Student ID <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                id="roster-new-student-badge"
                type="text"
                value={newBadgeCode}
                onChange={(e) => setNewBadgeCode(e.target.value)}
                maxLength={LIMITS.BADGE_CODE_MAX}
                placeholder="e.g. 884210"
                className="w-full min-h-[44px] bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm font-mono-tabular text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || !newStudentName.trim()}
              className="w-full min-h-[44px] py-2.5 px-4 bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-black font-bold text-sm rounded-xl transition-colors cursor-pointer"
            >
              {submitting ? 'Adding...' : 'Add Student'}
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-slate-300 leading-relaxed">
              Paste rows directly from your SIS (<span className="text-white font-semibold">Last, First</span>, row numbers, emails, or badge IDs). Duplicates are filtered automatically.
            </p>
            <textarea
              rows={5}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={'1. Carter, Jordan  884210\n2. Smith, Taylor\nMorgan Vance'}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3.5 text-sm font-mono-tabular text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
            />

            {parsedCandidates.length > 0 && (
              <div className="bg-slate-950 rounded-xl p-3.5 space-y-2 max-h-48 overflow-y-auto">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-emerald-400 tabular-nums">
                    {readyCandidates.length} ready to import
                  </span>
                  {parsedCandidates.length - readyCandidates.length > 0 && (
                    <span className="text-rose-400 tabular-nums">
                      {parsedCandidates.length - readyCandidates.length} duplicate skipped
                    </span>
                  )}
                </div>
                <div className="divide-y divide-slate-800/70">
                  {parsedCandidates.map((cand, idx) => (
                    <div
                      key={`${cand.name}_${idx}`}
                      className={`flex items-center justify-between text-xs py-1.5 ${
                        cand.isDuplicate ? 'text-slate-500 line-through' : 'text-slate-200'
                      }`}
                    >
                      <span className="font-semibold truncate">{cand.name}</span>
                      {cand.badgeCode && (
                        <span className="font-mono-tabular text-amber-300 shrink-0 ml-2">
                          #{cand.badgeCode}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleBulkSubmit}
              disabled={submitting || readyCandidates.length === 0}
              className="w-full min-h-[44px] py-2.5 px-4 bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-black font-bold text-sm rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              {readyCandidates.length > 0
                ? `Import ${readyCandidates.length} Students`
                : 'Import Roster List'}
            </button>
          </div>
        )}
      </div>

      {/* Right Column: Active Roster List */}
      <div className="lg:col-span-8 bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5 flex flex-col">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-bold text-xl text-white tracking-tight">
              Class Roster
            </h2>
            <p className="text-sm text-slate-400 mt-1 tabular-nums">
              {students.length} enrolled · {presentCount} present
              {tardyCount > 0 ? ` · ${tardyCount} tardy` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenReportUpload}
              className="min-h-[42px] px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-semibold rounded-xl flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
              title="Upload Section Rosters PDF report to sync State IDs, gender, pronouns, and guardian contacts"
            >
              <FileUp className="w-4 h-4 text-amber-400 shrink-0" />
              Import Student Info (PDF)
            </button>

            <div className="relative" ref={actionsMenuRef}>
              <button
                type="button"
                onClick={() => setActionsMenuOpen((prev) => !prev)}
                aria-expanded={actionsMenuOpen}
                aria-haspopup="menu"
                className="min-h-[42px] px-4 py-2 bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-200 text-sm font-semibold rounded-xl flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
              >
                Actions
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 transition-transform ${
                    actionsMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {actionsMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-56 bg-slate-900 border border-slate-700 rounded-xl shadow-xl py-1.5 z-40"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActionsMenuOpen(false);
                      void onMarkAllAttendance(true).catch(() => undefined);
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm font-medium text-emerald-300 hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    <CheckSquare className="w-4 h-4 shrink-0" />
                    Mark All Present
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActionsMenuOpen(false);
                      void onMarkAllAttendance(false).catch(() => undefined);
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm font-medium text-rose-300 hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    <XSquare className="w-4 h-4 shrink-0" />
                    Mark All Absent
                  </button>
                  {onOpenReferralEmail && (
                    <>
                      <div className="my-1 border-t border-slate-800" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setActionsMenuOpen(false);
                          onOpenReferralEmail();
                        }}
                        className="w-full px-4 py-2.5 text-left text-sm font-medium text-slate-200 hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Mail className="w-4 h-4 text-amber-400 shrink-0" />
                        Referrals &amp; Emails
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {students.length > 0 && (
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={rosterSearch}
              onChange={(e) => setRosterSearch(e.target.value)}
              placeholder="Find a student by name, badge, or State ID..."
              aria-label="Filter class roster"
              className="w-full min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-10 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
            {rosterSearch && (
              <button
                type="button"
                onClick={() => setRosterSearch('')}
                aria-label="Clear roster search"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        <div className="divide-y divide-slate-800/80">
          {filteredStudents.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-sm">
              {students.length === 0
                ? 'No students in this period yet. Add or paste students on the left.'
                : 'No students match your search.'}
            </div>
          ) : (
            filteredStudents.map((st) => {
              const status = getStatus(st);
              const needsSeat = groups.length > 0 && st.present && !seatedIds.has(st.id);
              const isEditingName = editingNameId === st.id;
              const isEditingBadge = editingBadgeId === st.id;
              const isDeleting = deletingId === st.id;
              const isMenuOpen = openRowMenuId === st.id;

              const metadataParts: string[] = [];
              if (st.badgeCode) metadataParts.push(`Badge #${st.badgeCode}`);
              if (st.stateId) metadataParts.push(`State ID #${st.stateId}`);
              if (st.gender || st.pronouns) {
                metadataParts.push([st.gender, st.pronouns].filter(Boolean).join(' · '));
              }
              metadataParts.push(
                `${Math.max(0, maxPasses - st.passesUsed)}/${maxPasses} passes left`
              );
              if (st.guardians && st.guardians.length > 0) {
                metadataParts.push(
                  st.guardians.length === 1
                    ? `Guardian: ${st.guardians[0].name}`
                    : `${st.guardians.length} Guardians`
                );
              }

              return (
                <div
                  key={st.id}
                  className="py-3.5 px-2 flex flex-col xl:flex-row xl:items-center justify-between gap-3 rounded-xl hover:bg-slate-950/50 transition-colors"
                >
                  {/* Student Name & Quiet Metadata */}
                  <div className="min-w-0 flex-1">
                    {isEditingName ? (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const trimmed = nameDraft.trim();
                          if (!trimmed || savingName) return;
                          setSavingName(true);
                          try {
                            await onRenameStudent(st.id, trimmed);
                            setEditingNameId(null);
                          } catch {
                            // toast surfaced by parent
                          } finally {
                            setSavingName(false);
                          }
                        }}
                        className="flex flex-wrap items-center gap-2 mb-1.5"
                      >
                        <input
                          type="text"
                          value={nameDraft}
                          onChange={(e) => setNameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setEditingNameId(null);
                          }}
                          maxLength={LIMITS.STUDENT_NAME_MAX}
                          placeholder="Student name..."
                          aria-label={`Edit name for ${st.name}`}
                          autoFocus
                          className="flex-1 min-w-[160px] max-w-[260px] min-h-[38px] bg-slate-950 border border-amber-400 rounded-lg px-3 py-1.5 text-sm font-semibold text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                        />
                        <button
                          type="submit"
                          disabled={savingName || !nameDraft.trim()}
                          className="min-h-[38px] px-3.5 bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-black font-bold text-xs rounded-lg cursor-pointer"
                        >
                          {savingName ? 'Saving...' : 'Save'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingNameId(null)}
                          className="min-h-[38px] px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`font-bold text-base truncate ${
                            status === 'absent'
                              ? 'text-slate-500 line-through'
                              : status === 'tardy'
                              ? 'text-amber-300'
                              : 'text-white'
                          }`}
                        >
                          {st.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNameId(st.id);
                            setNameDraft(st.name);
                            setEditingBadgeId(null);
                          }}
                          className="w-8 h-8 flex items-center justify-center text-slate-500 hover:text-amber-300 hover:bg-slate-800 rounded-lg cursor-pointer transition-colors shrink-0"
                          title={`Edit ${st.name}'s name`}
                          aria-label={`Edit ${st.name}'s name`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {isEditingBadge ? (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (savingBadge) return;
                          setSavingBadge(true);
                          try {
                            await onUpdateBadgeCode(st.id, badgeDraft.trim());
                            setEditingBadgeId(null);
                          } catch {
                            // toast surfaced by parent
                          } finally {
                            setSavingBadge(false);
                          }
                        }}
                        className="flex flex-wrap items-center gap-2 mt-1.5"
                      >
                        <input
                          type="text"
                          value={badgeDraft}
                          onChange={(e) => setBadgeDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setEditingBadgeId(null);
                          }}
                          maxLength={LIMITS.BADGE_CODE_MAX}
                          placeholder="Badge / ID #"
                          aria-label={`Badge ID for ${st.name}`}
                          autoFocus
                          className="w-36 min-h-[36px] bg-slate-950 border border-amber-400 rounded-lg px-2.5 py-1 text-xs font-mono-tabular text-white focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={savingBadge}
                          className="min-h-[36px] px-3 bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-black font-bold text-xs rounded-lg cursor-pointer"
                        >
                          {savingBadge ? 'Saving...' : 'Save'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingBadgeId(null)}
                          className="min-h-[36px] px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <p className="text-xs text-slate-400 mt-0.5 leading-relaxed truncate tabular-nums">
                        {metadataParts.join(' · ')}
                      </p>
                    )}
                  </div>

                  {/* Row Actions: Large Touch Attendance + Seat + Info + Overflow Menu */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {needsSeat && (
                      <button
                        type="button"
                        onClick={() => void onDropTardyIntoSeat(st.id).catch(() => undefined)}
                        className="min-h-[40px] px-3.5 bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs sm:text-sm rounded-xl flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        title="Drop late arrival directly into an open table seat without reshuffling"
                      >
                        <UserCheck className="w-4 h-4 shrink-0" />
                        Seat Now
                      </button>
                    )}

                    <div
                      role="group"
                      aria-label={`Attendance for ${st.name}`}
                      className="inline-flex items-center p-1 bg-slate-950 border border-slate-800 rounded-xl shrink-0"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          void onSetAttendanceStatus(st.id, 'present').catch(() => undefined)
                        }
                        aria-pressed={status === 'present'}
                        className={`min-h-[34px] px-3 rounded-lg text-xs sm:text-sm font-bold cursor-pointer transition-colors whitespace-nowrap ${
                          status === 'present'
                            ? 'bg-emerald-500 text-black'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Present
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void onSetAttendanceStatus(st.id, 'tardy').catch(() => undefined)
                        }
                        aria-pressed={status === 'tardy'}
                        className={`min-h-[34px] px-3 rounded-lg text-xs sm:text-sm font-bold cursor-pointer transition-colors whitespace-nowrap ${
                          status === 'tardy'
                            ? 'bg-amber-400 text-black'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Tardy
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void onSetAttendanceStatus(st.id, 'absent').catch(() => undefined)
                        }
                        aria-pressed={status === 'absent'}
                        className={`min-h-[34px] px-3 rounded-lg text-xs sm:text-sm font-bold cursor-pointer transition-colors whitespace-nowrap ${
                          status === 'absent'
                            ? 'bg-rose-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Absent
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenStudentInfo(st)}
                      className="min-h-[40px] px-3.5 bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-xs sm:text-sm rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                      title={`View or edit student info and guardian contacts for ${st.name}`}
                      aria-label={`View or edit info for ${st.name}`}
                    >
                      <UserCog className="w-4 h-4 text-amber-400 shrink-0" />
                      Info
                    </button>

                    <div className="relative" data-roster-row-menu>
                      <button
                        type="button"
                        onClick={() =>
                          setOpenRowMenuId((prev) => (prev === st.id ? null : st.id))
                        }
                        aria-expanded={isMenuOpen}
                        aria-haspopup="menu"
                        aria-label={`More actions for ${st.name}`}
                        className="w-10 h-10 bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white rounded-xl flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>

                      {isMenuOpen && (
                        <div
                          role="menu"
                          className="absolute right-0 mt-1.5 w-52 bg-slate-900 border border-slate-700 rounded-xl shadow-xl py-1.5 z-40"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenRowMenuId(null);
                              setEditingNameId(st.id);
                              setNameDraft(st.name);
                              setEditingBadgeId(null);
                            }}
                            className="w-full px-4 py-2.5 text-left text-sm font-medium text-slate-200 hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                          >
                            <Pencil className="w-4 h-4 text-slate-400 shrink-0" />
                            Edit Name
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenRowMenuId(null);
                              setEditingBadgeId(st.id);
                              setBadgeDraft(st.badgeCode || '');
                              setEditingNameId(null);
                            }}
                            className="w-full px-4 py-2.5 text-left text-sm font-medium text-slate-200 hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                          >
                            <IdCard className="w-4 h-4 text-slate-400 shrink-0" />
                            {st.badgeCode ? 'Edit Badge ID' : 'Set Badge ID'}
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenRowMenuId(null);
                              onOpenStudentHistory(st);
                            }}
                            className="w-full px-4 py-2.5 text-left text-sm font-medium text-slate-200 hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                          >
                            <History className="w-4 h-4 text-amber-400 shrink-0" />
                            Pass History
                          </button>
                          {onOpenReferralEmail && (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenRowMenuId(null);
                                onOpenReferralEmail(st);
                              }}
                              className="w-full px-4 py-2.5 text-left text-sm font-medium text-slate-200 hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                            >
                              <Mail className="w-4 h-4 text-emerald-400 shrink-0" />
                              Referral &amp; Email
                            </button>
                          )}
                          <div className="my-1 border-t border-slate-800" />
                          <button
                            type="button"
                            role="menuitem"
                            disabled={isDeleting}
                            onClick={async () => {
                              if (isDeleting) return;
                              setOpenRowMenuId(null);
                              setDeletingId(st.id);
                              try {
                                await onDeleteStudent(st.id);
                              } catch {
                                // toast surfaced by parent
                              } finally {
                                setDeletingId((prev) => (prev === st.id ? null : prev));
                              }
                            }}
                            className="w-full px-4 py-2.5 text-left text-sm font-medium text-rose-400 hover:bg-rose-950/50 disabled:opacity-40 flex items-center gap-2.5 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4 shrink-0" />
                            {isDeleting ? 'Removing...' : 'Remove from Roster'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
};
