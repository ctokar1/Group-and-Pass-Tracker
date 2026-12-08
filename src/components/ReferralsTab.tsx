import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  ExternalLink,
  FileText,
  IdCard,
  Mail,
  RotateCcw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import type { ClassSectionDoc, PassLogDoc, StudentDoc } from '../types/classroom';
import {
  COHORT_PRESETS,
  computeStudentPassStats,
  deriveTeacherDisplayName,
  formatOrdinal,
  generateReferralAndEmail,
  INFRACTION_OPTIONS,
  SETTING_RESPONSE_OPTIONS,
  type InfractionType,
  type ReferralClassLevel,
} from '../lib/referralTemplates';

const STUDENT_COHORT_STORAGE_KEY = 'tiger_student_cohorts_v1';
const SECTION_COHORT_STORAGE_KEY = 'tiger_section_cohorts_v1';
const PARENT_EMAIL_STORAGE_KEY = 'tiger_parent_emails_v1';
const TEACHER_SIGN_STORAGE_KEY = 'tiger_teacher_signature_v1';

export interface ReferralTabInitialContext {
  requestKey?: number;
  studentId?: string;
  studentName?: string;
  defaultInfractions?: InfractionType[];
  defaultOccurrence?: number;
}

interface ReferralsTabProps {
  initialContext?: ReferralTabInitialContext | null;
  section: ClassSectionDoc | undefined;
  students: StudentDoc[];
  passLogs: PassLogDoc[];
  maxPasses?: number;
  teacherEmail: string;
  onOpenStudentInfo?: (student: StudentDoc) => void;
  onCopied?: (msg: string) => void;
}

type RosterQuickFilter = 'all' | 'tardy' | 'absent' | 'max_passes' | 'has_email';

function readStorageMap(key: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeStorageValue(key: string, mapKey: string, val: string) {
  try {
    const current = readStorageMap(key);
    current[mapKey] = val;
    localStorage.setItem(key, JSON.stringify(current));
  } catch {
    // ignore storage quota errors
  }
}

function todayInputValue(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getUniqueGuardianEmails(student?: StudentDoc): string[] {
  if (!student?.guardians || student.guardians.length === 0) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const guardian of student.guardians) {
    const raw = (guardian.email || '').trim();
    if (!raw) continue;
    const lower = raw.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      result.push(raw);
    }
  }
  return result;
}

function defaultResponsesForInfractions(infs: InfractionType[]): string[] {
  const next = ['private_conference', 'verbal_warning'];
  if (infs.includes('tardy')) next.push('tardy_door_greet');
  if (infs.includes('cutting')) next.push('cutting_attendance_verify');
  if (infs.includes('bathroom')) next.push('bathroom_passing_period');
  return next;
}

export const ReferralsTab: React.FC<ReferralsTabProps> = ({
  initialContext,
  section,
  students,
  passLogs,
  maxPasses = 4,
  teacherEmail,
  onOpenStudentInfo,
  onCopied,
}) => {
  const sortedStudents = useMemo(
    () => [...students].sort((a, b) => a.name.localeCompare(b.name)),
    [students]
  );

  const [studentSearch, setStudentSearch] = useState('');
  const [quickFilter, setQuickFilter] = useState<RosterQuickFilter>('all');

  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [manualStudentName, setManualStudentName] = useState('');
  const [cohort, setCohort] = useState('2030');
  const [infractions, setInfractions] = useState<InfractionType[]>(['tardy']);
  const [occurrence, setOccurrence] = useState<number>(1);
  const [includeOccurrenceInTitle, setIncludeOccurrenceInTitle] = useState(false);
  const [classLevel, setClassLevel] = useState<ReferralClassLevel>('Class 1');
  const [scocCode, setScocCode] = useState('');
  const [incidentDate, setIncidentDate] = useState(() => todayInputValue());
  const [minutesLate, setMinutesLate] = useState('');
  const [additionalContext, setAdditionalContext] = useState('');
  const [selectedResponseIds, setSelectedResponseIds] = useState<string[]>([
    'private_conference',
    'verbal_warning',
    'tardy_door_greet',
  ]);
  const [customIntervention, setCustomIntervention] = useState('');
  const [includePassStats, setIncludePassStats] = useState(true);
  const [teacherSignature, setTeacherSignature] = useState(() => {
    try {
      return localStorage.getItem(TEACHER_SIGN_STORAGE_KEY) || deriveTeacherDisplayName(teacherEmail);
    } catch {
      return deriveTeacherDisplayName(teacherEmail);
    }
  });

  const [showGuidelines, setShowGuidelines] = useState(true);
  const [outputView, setOutputView] = useState<'both' | 'referral' | 'email'>('both');

  // Editable draft overrides
  const [titleDraft, setTitleDraft] = useState('');
  const [titleDirty, setTitleDirty] = useState(false);
  const [referralDraft, setReferralDraft] = useState('');
  const [referralDirty, setReferralDirty] = useState(false);
  const [emailSubjectDraft, setEmailSubjectDraft] = useState('');
  const [emailSubjectDirty, setEmailSubjectDirty] = useState(false);
  const [emailBodyDraft, setEmailBodyDraft] = useState('');
  const [emailBodyDirty, setEmailBodyDirty] = useState(false);

  const [parentEmailTo, setParentEmailTo] = useState('');
  const [parentEmailDirty, setParentEmailDirty] = useState(false);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const applyStudentContext = (
    matchedStudent: StudentDoc | undefined,
    overrideInfractions?: InfractionType[],
    overrideOccurrence?: number,
    explicitCustomName?: string
  ) => {
    const studentCohorts = readStorageMap(STUDENT_COHORT_STORAGE_KEY);
    const sectionCohorts = readStorageMap(SECTION_COHORT_STORAGE_KEY);
    const parentEmails = readStorageMap(PARENT_EMAIL_STORAGE_KEY);

    if (matchedStudent) {
      setSelectedStudentId(matchedStudent.id);
      setManualStudentName('');

      const syncedList = getUniqueGuardianEmails(matchedStudent);
      const fallbackEmail = parentEmails[matchedStudent.id] || '';
      setParentEmailTo(syncedList.length > 0 ? syncedList.join(', ') : fallbackEmail);
      setParentEmailDirty(false);

      const rememberedCohort =
        studentCohorts[matchedStudent.id] ||
        (section?.id && sectionCohorts[section.id]) ||
        '2030';
      setCohort(rememberedCohort);

      const nextInf: InfractionType[] =
        overrideInfractions && overrideInfractions.length > 0
          ? overrideInfractions
          : matchedStudent.attendanceStatus === 'tardy'
          ? ['tardy']
          : matchedStudent.attendanceStatus === 'absent' || !matchedStudent.present
          ? ['cutting']
          : matchedStudent.passesUsed >= maxPasses
          ? ['bathroom']
          : ['tardy'];
      setInfractions(nextInf);

      const nextOcc =
        overrideOccurrence && overrideOccurrence >= 1
          ? overrideOccurrence
          : nextInf.includes('bathroom')
          ? Math.max(1, matchedStudent.passesUsed)
          : 1;
      setOccurrence(nextOcc);
      setSelectedResponseIds(defaultResponsesForInfractions(nextInf));
    } else {
      setSelectedStudentId('__custom__');
      setManualStudentName(explicitCustomName || '');
      setParentEmailTo('');
      setParentEmailDirty(false);

      const rememberedCohort = (section?.id && sectionCohorts[section.id]) || '2030';
      setCohort(rememberedCohort);

      const nextInf: InfractionType[] =
        overrideInfractions && overrideInfractions.length > 0 ? overrideInfractions : ['tardy'];
      setInfractions(nextInf);
      setOccurrence(overrideOccurrence && overrideOccurrence >= 1 ? overrideOccurrence : 1);
      setSelectedResponseIds(defaultResponsesForInfractions(nextInf));
    }

    setTitleDirty(false);
    setReferralDirty(false);
    setEmailSubjectDirty(false);
    setEmailBodyDirty(false);
    setMinutesLate('');
    setAdditionalContext('');
    setCustomIntervention('');
    setCopiedKey(null);
  };

  // Apply explicit jump context (e.g. from Roster, Hall Passes, Pass History, or Student Info)
  useEffect(() => {
    const targetStudent =
      (initialContext?.studentId &&
        sortedStudents.find((s) => s.id === initialContext.studentId)) ||
      (initialContext?.studentName
        ? sortedStudents.find(
            (s) => s.name.trim().toLowerCase() === initialContext.studentName?.trim().toLowerCase()
          )
        : undefined) ||
      sortedStudents[0];

    const customNameOnly =
      initialContext?.studentId === '__custom__' ? initialContext.studentName : undefined;

    applyStudentContext(
      initialContext?.studentId === '__custom__' ? undefined : targetStudent,
      initialContext?.defaultInfractions,
      initialContext?.defaultOccurrence,
      customNameOnly
    );
    setStudentSearch('');
    setQuickFilter('all');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialContext?.requestKey, section?.id]);

  // Ensure a valid student is selected once roster finishes loading if none was selected yet
  useEffect(() => {
    if (sortedStudents.length === 0) return;
    if (
      selectedStudentId &&
      (selectedStudentId === '__custom__' || sortedStudents.some((s) => s.id === selectedStudentId))
    ) {
      return;
    }
    const targetStudent =
      (initialContext?.studentId &&
        sortedStudents.find((s) => s.id === initialContext.studentId)) ||
      sortedStudents[0];
    applyStudentContext(
      targetStudent,
      initialContext?.defaultInfractions,
      initialContext?.defaultOccurrence
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sortedStudents]);

  const activeStudent = useMemo(
    () => sortedStudents.find((s) => s.id === selectedStudentId),
    [sortedStudents, selectedStudentId]
  );

  const syncedGuardianEmails = useMemo(
    () => getUniqueGuardianEmails(activeStudent),
    [activeStudent]
  );
  const syncedGuardianEmailJoined = syncedGuardianEmails.join(', ');

  // Whenever the active student's saved info email(s) load or update (e.g. PDF upload or Student Info modal save),
  // automatically use the email listed in their info unless the user intentionally overrode it in this draft.
  useEffect(() => {
    if (!activeStudent || parentEmailDirty) return;
    if (syncedGuardianEmailJoined) {
      setParentEmailTo(syncedGuardianEmailJoined);
    } else {
      const parentEmails = readStorageMap(PARENT_EMAIL_STORAGE_KEY);
      setParentEmailTo(parentEmails[activeStudent.id] || '');
    }
  }, [activeStudent, syncedGuardianEmailJoined, parentEmailDirty]);

  const filteredQuickStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return sortedStudents.filter((st) => {
      if (q && !st.name.toLowerCase().includes(q)) return false;
      if (quickFilter === 'tardy') return st.attendanceStatus === 'tardy';
      if (quickFilter === 'absent') {
        return st.attendanceStatus === 'absent' || !st.present;
      }
      if (quickFilter === 'max_passes') return st.passesUsed >= maxPasses;
      if (quickFilter === 'has_email') return getUniqueGuardianEmails(st).length > 0;
      return true;
    });
  }, [sortedStudents, studentSearch, quickFilter, maxPasses]);

  const filterCounts = useMemo(
    () => ({
      all: sortedStudents.length,
      tardy: sortedStudents.filter((s) => s.attendanceStatus === 'tardy').length,
      absent: sortedStudents.filter((s) => s.attendanceStatus === 'absent' || !s.present).length,
      max_passes: sortedStudents.filter((s) => s.passesUsed >= maxPasses).length,
      has_email: sortedStudents.filter((s) => getUniqueGuardianEmails(s).length > 0).length,
    }),
    [sortedStudents, maxPasses]
  );

  const resolvedStudentName =
    selectedStudentId === '__custom__'
      ? manualStudentName.trim() || 'Student Name'
      : activeStudent?.name || initialContext?.studentName || 'Student Name';

  const passStats = useMemo(
    () => computeStudentPassStats(activeStudent, passLogs, maxPasses),
    [activeStudent, passLogs, maxPasses]
  );

  const generated = useMemo(
    () =>
      generateReferralAndEmail({
        studentName: resolvedStudentName,
        cohort,
        sectionName: section?.name || 'Class Period',
        infractions,
        occurrence,
        includeOccurrenceInTitle,
        classLevel,
        scocCode,
        incidentDate,
        minutesLate,
        additionalContext,
        selectedResponseIds,
        customIntervention,
        includePassStats,
        passStats,
        teacherSignature,
      }),
    [
      resolvedStudentName,
      cohort,
      section?.name,
      infractions,
      occurrence,
      includeOccurrenceInTitle,
      classLevel,
      scocCode,
      incidentDate,
      minutesLate,
      additionalContext,
      selectedResponseIds,
      customIntervention,
      includePassStats,
      passStats,
      teacherSignature,
    ]
  );

  useEffect(() => {
    if (!titleDirty) setTitleDraft(generated.referralTitle);
  }, [generated.referralTitle, titleDirty]);

  useEffect(() => {
    if (!referralDirty) setReferralDraft(generated.referralBody);
  }, [generated.referralBody, referralDirty]);

  useEffect(() => {
    if (!emailSubjectDirty) setEmailSubjectDraft(generated.emailSubject);
  }, [generated.emailSubject, emailSubjectDirty]);

  useEffect(() => {
    if (!emailBodyDirty) setEmailBodyDraft(generated.emailBody);
  }, [generated.emailBody, emailBodyDirty]);

  const toggleInfraction = (id: InfractionType) => {
    setInfractions((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== id);
      }
      return [...prev, id];
    });
  };

  const toggleResponse = (id: string) => {
    setSelectedResponseIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCohortChange = (nextCohort: string) => {
    setCohort(nextCohort);
    if (activeStudent) {
      writeStorageValue(STUDENT_COHORT_STORAGE_KEY, activeStudent.id, nextCohort);
    }
    if (section?.id) {
      writeStorageValue(SECTION_COHORT_STORAGE_KEY, section.id, nextCohort);
    }
  };

  const handleStudentSelectChange = (nextId: string) => {
    if (nextId === '__custom__') {
      applyStudentContext(undefined, infractions, occurrence, '');
      return;
    }
    const matched = sortedStudents.find((s) => s.id === nextId);
    if (matched) {
      applyStudentContext(matched);
    }
  };

  const handleParentEmailToChange = (nextEmail: string, markDirty = true) => {
    setParentEmailDirty(markDirty);
    setParentEmailTo(nextEmail);
    if (activeStudent) {
      writeStorageValue(PARENT_EMAIL_STORAGE_KEY, activeStudent.id, nextEmail);
    }
  };

  const handleTeacherSignChange = (nextSign: string) => {
    setTeacherSignature(nextSign);
    try {
      localStorage.setItem(TEACHER_SIGN_STORAGE_KEY, nextSign);
    } catch {
      // ignore storage errors
    }
  };

  const handleCopy = async (key: string, text: string, toastMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onCopied?.(toastMsg);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const relevantInterventions = SETTING_RESPONSE_OPTIONS.filter(
    (opt) =>
      opt.categories.includes('all') ||
      opt.categories.some((cat) => cat !== 'all' && infractions.includes(cat))
  );

  const hasSettingResponseDocumented =
    selectedResponseIds.length > 0 || customIntervention.trim().length > 0;

  // Always prefer the explicit field if present, otherwise fall back directly to any saved student info email(s)
  const effectiveRecipientEmail =
    parentEmailTo.trim() || syncedGuardianEmailJoined;

  const mailtoHref = `mailto:${encodeURIComponent(
    effectiveRecipientEmail
  )}?subject=${encodeURIComponent(
    emailSubjectDraft
  )}&body=${encodeURIComponent(emailBodyDraft)}`;

  const gmailParams = new URLSearchParams({
    view: 'cm',
    fs: '1',
    su: emailSubjectDraft,
    body: emailBodyDraft,
  });
  if (effectiveRecipientEmail) {
    gmailParams.set('to', effectiveRecipientEmail);
  }
  if (teacherEmail.trim()) {
    gmailParams.set('authuser', teacherEmail.trim());
  }
  const gmailComposeHref = `https://mail.google.com/mail/?${gmailParams.toString()}`;

  return (
    <section className="space-y-5">
      {/* Page Header & Quick Roster Filter Strip */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-black text-lg sm:text-xl text-white truncate">
                Referrals &amp; Parent/Guardian Emails
              </h2>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400 mt-0.5">
                <span className="truncate">{section?.name || 'Class Period'}</span>
                <span aria-hidden="true">·</span>
                <span className="text-slate-200 font-semibold truncate">{resolvedStudentName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">Cohort {cohort || '2030'}</span>
                <span aria-hidden="true">·</span>
                <span className="text-amber-300 font-semibold font-mono-tabular">
                  {formatOrdinal(occurrence)} Occurrence
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {activeStudent && onOpenStudentInfo && (
              <button
                type="button"
                onClick={() => onOpenStudentInfo(activeStudent)}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <IdCard className="w-3.5 h-3.5 text-amber-300" />
                <span>View / Edit Student Info</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowGuidelines((v) => !v)}
              className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Discipline Reminders</span>
              {showGuidelines ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Official Discipline & Referral Reminders */}
        {showGuidelines && (
          <div className="border border-amber-500/30 bg-slate-950/70 rounded-xl p-3.5 text-xs space-y-1.5">
            <div className="font-extrabold text-amber-300 flex flex-wrap items-center gap-1.5">
              <span>📝 Discipline &amp; Referral Reminders</span>
              <span className="text-slate-400 font-medium">
                · Strengthening consistency and accountability
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-slate-300 leading-relaxed">
              <div>
                <span className="font-bold text-white">1. Referral Titles:</span> Include
                student&apos;s name, cohort, and brief context for timely follow-up{' '}
                <span className="text-amber-300 font-mono-tabular">
                  (Example - 2030 J.Doe Tardy to Class)
                </span>
                .
              </div>
              <div>
                <span className="font-bold text-white">2. Setting-Level Responses:</span> Implement
                and document classroom interventions before submitting. Class 1 referrals may be
                returned if these steps are not documented.
              </div>
              <div>
                <span className="font-bold text-white">3. SCOC Reference:</span> Updated SCOC Cheat
                Sheet coming soon for staff reference when logging infractions!
              </div>
            </div>
          </div>
        )}

        {/* Quick Student Search & Filter Strip */}
        <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-950 border border-slate-800 rounded-xl text-xs">
            {(
              [
                { id: 'all', label: `All (${filterCounts.all})` },
                { id: 'tardy', label: `Tardy (${filterCounts.tardy})` },
                { id: 'absent', label: `Absent (${filterCounts.absent})` },
                { id: 'max_passes', label: `Maxed Passes (${filterCounts.max_passes})` },
                { id: 'has_email', label: `Has Email (${filterCounts.has_email})` },
              ] as Array<{ id: RosterQuickFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setQuickFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer font-mono-tabular ${
                  quickFilter === tab.id
                    ? 'bg-amber-400 text-black'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              placeholder="Filter student list..."
              className="bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400 w-56"
            />
          </div>
        </div>
      </div>

      {/* Main Two-Column Generator & Live Editable Output */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Inputs & Setting-Level Responses */}
        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-5">
          {/* Student & Cohort */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1">
                <label
                  htmlFor="ref-student-select"
                  className="text-xs font-bold text-slate-300 block"
                >
                  Student
                </label>
                <select
                  id="ref-student-select"
                  value={selectedStudentId}
                  onChange={(e) => handleStudentSelectChange(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-amber-400 cursor-pointer"
                >
                  {filteredQuickStudents.map((st) => {
                    const emailCount = getUniqueGuardianEmails(st).length;
                    return (
                      <option key={st.id} value={st.id}>
                        {st.name}
                        {st.attendanceStatus === 'tardy' ? ' (Tardy)' : ''}
                        {st.attendanceStatus === 'absent' || !st.present ? ' (Absent)' : ''}
                        {st.passesUsed > 0 ? ` · ${st.passesUsed}/${maxPasses} passes` : ''}
                        {emailCount > 0 ? ' · Email on file' : ''}
                      </option>
                    );
                  })}
                  {activeStudent &&
                    !filteredQuickStudents.some((st) => st.id === activeStudent.id) && (
                      <option value={activeStudent.id}>{activeStudent.name}</option>
                    )}
                  <option value="__custom__">+ Enter Custom Student Name…</option>
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="ref-cohort-input"
                  className="text-xs font-bold text-slate-300 block"
                >
                  Cohort Year
                </label>
                <input
                  id="ref-cohort-input"
                  type="text"
                  value={cohort}
                  onChange={(e) => handleCohortChange(e.target.value)}
                  maxLength={12}
                  placeholder="2030"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono-tabular font-bold text-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>
            </div>

            {selectedStudentId === '__custom__' && (
              <div>
                <input
                  type="text"
                  value={manualStudentName}
                  onChange={(e) => setManualStudentName(e.target.value)}
                  placeholder="Enter student full name (e.g. Jordan Doe)..."
                  className="w-full bg-slate-950 border border-amber-400/60 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>
            )}

            {/* Quick Student Chips when filtered or searching */}
            {(quickFilter !== 'all' || studentSearch.trim().length > 0) &&
              filteredQuickStudents.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {filteredQuickStudents.slice(0, 10).map((st) => {
                    const isSelected = st.id === selectedStudentId;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => handleStudentSelectChange(st.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors whitespace-nowrap cursor-pointer ${
                          isSelected
                            ? 'bg-amber-400 text-black border-amber-300'
                            : 'bg-slate-950 hover:bg-slate-800 text-slate-300 border-slate-800'
                        }`}
                      >
                        {st.name}
                      </button>
                    );
                  })}
                </div>
              )}

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-400 mr-1">Quick Cohort:</span>
              {COHORT_PRESETS.map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => handleCohortChange(yr)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono-tabular font-bold border transition-colors cursor-pointer ${
                    cohort === yr
                      ? 'bg-amber-400 text-black border-amber-300'
                      : 'bg-slate-950 hover:bg-slate-800 text-slate-300 border-slate-800'
                  }`}
                >
                  {yr}
                </button>
              ))}
            </div>
          </div>

          {/* Infraction Selection */}
          <div className="space-y-2 pt-4 border-t border-slate-800">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-300">Infraction Reason(s)</span>
              <span className="text-[11px] text-slate-400">Select one or more</span>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {INFRACTION_OPTIONS.map((opt) => {
                const active = infractions.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleInfraction(opt.id)}
                    className={`text-left p-2.5 rounded-xl border transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                      active
                        ? 'bg-amber-400/15 border-amber-400 text-white'
                        : 'bg-slate-950/70 hover:bg-slate-950 border-slate-800 text-slate-300'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-extrabold flex items-center gap-2">
                        <span className={active ? 'text-amber-300' : 'text-slate-200'}>
                          {opt.label}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">{opt.description}</p>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 ${
                        active
                          ? 'bg-amber-400 border-amber-300 text-black'
                          : 'bg-slate-900 border-slate-700 text-transparent'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Occurrence Number & Metadata */}
          <div className="space-y-3 pt-4 border-t border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-300">Occurrence Number</span>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setOccurrence(num)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono-tabular font-bold border transition-colors cursor-pointer ${
                      occurrence === num
                        ? 'bg-amber-400 text-black border-amber-300'
                        : 'bg-slate-950 hover:bg-slate-800 text-slate-300 border-slate-800'
                    }`}
                  >
                    {formatOrdinal(num)}
                  </button>
                ))}
                <input
                  type="number"
                  min={1}
                  max={50}
                  aria-label="Custom occurrence number"
                  value={occurrence}
                  onChange={(e) =>
                    setOccurrence(Math.max(1, Math.min(50, parseInt(e.target.value, 10) || 1)))
                  }
                  className="w-14 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-center text-xs font-mono-tabular font-black text-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label
                  htmlFor="ref-class-level"
                  className="text-[11px] font-semibold text-slate-400 block"
                >
                  Referral Level
                </label>
                <select
                  id="ref-class-level"
                  value={classLevel}
                  onChange={(e) => setClassLevel(e.target.value as ReferralClassLevel)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-amber-400 cursor-pointer"
                >
                  <option value="Class 1">Class 1</option>
                  <option value="Class 2">Class 2</option>
                  <option value="Admin Follow-Up">Admin Follow-Up</option>
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="ref-scoc-code"
                  className="text-[11px] font-semibold text-slate-400 block"
                >
                  SCOC Ref (Optional)
                </label>
                <input
                  id="ref-scoc-code"
                  type="text"
                  value={scocCode}
                  onChange={(e) => setScocCode(e.target.value)}
                  placeholder="e.g. 1A / Cheat Sheet"
                  maxLength={40}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>

              <div className="space-y-1 col-span-2 sm:col-span-1">
                <label
                  htmlFor="ref-date"
                  className="text-[11px] font-semibold text-slate-400 block"
                >
                  Date
                </label>
                <input
                  id="ref-date"
                  type="date"
                  value={incidentDate}
                  onChange={(e) => setIncidentDate(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-mono-tabular text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeOccurrenceInTitle}
                onChange={(e) => setIncludeOccurrenceInTitle(e.target.checked)}
                className="w-4 h-4 rounded border-slate-700 bg-slate-950 text-amber-400 cursor-pointer"
              />
              <span>Include occurrence # in referral title</span>
            </label>

            {infractions.includes('tardy') && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="ref-mins-late"
                  className="text-xs font-semibold text-slate-300 whitespace-nowrap"
                >
                  Minutes Late (optional):
                </label>
                <input
                  id="ref-mins-late"
                  type="number"
                  min={1}
                  max={90}
                  value={minutesLate}
                  onChange={(e) => setMinutesLate(e.target.value)}
                  placeholder="e.g. 8"
                  className="w-24 bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-mono-tabular text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>
            )}

            {infractions.includes('bathroom') && activeStudent && (
              <label className="flex items-start gap-2.5 bg-slate-950/70 border border-slate-800 rounded-xl p-2.5 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includePassStats}
                  onChange={(e) => setIncludePassStats(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-700 bg-slate-950 text-amber-400 mt-0.5 cursor-pointer"
                />
                <span className="font-mono-tabular">
                  Include live hall pass stats ({passStats.passesUsed}/{maxPasses} quarter passes used ·{' '}
                  {passStats.totalTrips} logged trips)
                </span>
              </label>
            )}

            <div className="space-y-1">
              <label
                htmlFor="ref-extra-context"
                className="text-[11px] font-semibold text-slate-400 block"
              >
                Additional Context Note (optional — keep gender-neutral)
              </label>
              <textarea
                id="ref-extra-context"
                rows={2}
                value={additionalContext}
                onChange={(e) => setAdditionalContext(e.target.value)}
                placeholder="Optional objective details (e.g. arrived at 9:04 AM during guided practice)..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>
          </div>

          {/* Setting-Level Responses */}
          <div className="space-y-2.5 pt-4 border-t border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                Setting-Level Responses Implemented
              </span>
              <span className="text-[11px] font-mono-tabular text-amber-300">
                {selectedResponseIds.length + (customIntervention.trim() ? 1 : 0)} selected
              </span>
            </div>

            {!hasSettingResponseDocumented && (
              <div className="bg-rose-950/40 border border-rose-500/50 rounded-xl p-2.5 text-[11px] text-rose-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>
                  Document at least 1 setting-level response so this Class 1 referral is not returned
                  by administration.
                </span>
              </div>
            )}

            <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
              {relevantInterventions.map((opt) => {
                const checked = selectedResponseIds.includes(opt.id);
                return (
                  <label
                    key={opt.id}
                    className={`flex items-start gap-2.5 p-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'bg-slate-950 border-amber-400/50 text-slate-100'
                        : 'bg-slate-950/50 border-slate-800/80 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleResponse(opt.id)}
                      className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-amber-400 mt-0.5 cursor-pointer shrink-0"
                    />
                    <span className="leading-snug">{opt.label}</span>
                  </label>
                );
              })}
            </div>

            <input
              type="text"
              value={customIntervention}
              onChange={(e) => setCustomIntervention(e.target.value)}
              placeholder="Add custom classroom intervention..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>

          {/* Teacher Sign-Off */}
          <div className="space-y-1 pt-4 border-t border-slate-800">
            <label
              htmlFor="ref-teacher-sign"
              className="text-xs font-bold text-slate-300 block"
            >
              Teacher Email Signature
            </label>
            <input
              id="ref-teacher-sign"
              type="text"
              value={teacherSignature}
              onChange={(e) => handleTeacherSignChange(e.target.value)}
              maxLength={80}
              placeholder="C. Tokar"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>
        </div>

        {/* Right Column: Live Editable Referral & Parent Email */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-xl text-xs">
              <button
                type="button"
                onClick={() => setOutputView('both')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  outputView === 'both' ? 'bg-amber-400 text-black' : 'text-slate-400 hover:text-white'
                }`}
              >
                All Outputs
              </button>
              <button
                type="button"
                onClick={() => setOutputView('referral')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  outputView === 'referral'
                    ? 'bg-amber-400 text-black'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Admin Referral
              </button>
              <button
                type="button"
                onClick={() => setOutputView('email')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  outputView === 'email'
                    ? 'bg-amber-400 text-black'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Parent/Guardian Email
              </button>
            </div>

            <span className="text-[11px] text-slate-400">
              Gender-neutral (they/them/their) · Generic Parent/Guardian greeting
            </span>
          </div>

          {/* 1. Admin Referral Output */}
          {(outputView === 'both' || outputView === 'referral') && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-extrabold text-sm text-white flex items-center gap-2">
                  <FileText className="w-4 h-4 text-amber-400" />
                  Admin Discipline Referral
                </h3>
                <div className="flex items-center gap-2">
                  {(titleDirty || referralDirty) && (
                    <button
                      type="button"
                      onClick={() => {
                        setTitleDirty(false);
                        setReferralDirty(false);
                        setTitleDraft(generated.referralTitle);
                        setReferralDraft(generated.referralBody);
                      }}
                      className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold rounded-lg border border-slate-700 flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset Draft
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(
                        'referralBody',
                        referralDraft,
                        `Copied referral write-up for ${resolvedStudentName}`
                      )
                    }
                    className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-black font-black text-xs rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    {copiedKey === 'referralBody' ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Copied Referral
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-3.5 h-3.5" />
                        Copy Full Referral
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Referral Title Row */}
              <div className="space-y-1">
                <label
                  htmlFor="ref-output-title"
                  className="text-[11px] font-semibold text-slate-400 block"
                >
                  Referral Title (Cohort + Name + Context)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="ref-output-title"
                    type="text"
                    value={titleDraft}
                    onChange={(e) => {
                      setTitleDirty(true);
                      setTitleDraft(e.target.value);
                    }}
                    className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-extrabold text-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy('referralTitle', titleDraft, 'Copied referral title!')
                    }
                    className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl border border-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'referralTitle' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-3.5 h-3.5" />
                        <span>Copy Title</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Referral Narrative Textarea */}
              <div className="space-y-1">
                <label
                  htmlFor="ref-output-body"
                  className="text-[11px] font-semibold text-slate-400 block"
                >
                  Referral Narrative &amp; Setting-Level Responses (Editable)
                </label>
                <textarea
                  id="ref-output-body"
                  rows={outputView === 'referral' ? 18 : 11}
                  value={referralDraft}
                  onChange={(e) => {
                    setReferralDirty(true);
                    setReferralDraft(e.target.value);
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-xs text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-amber-400 font-sans"
                />
              </div>
            </div>
          )}

          {/* 2. Parent/Guardian Email Output */}
          {(outputView === 'both' || outputView === 'email') && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-extrabold text-sm text-white flex items-center gap-2">
                  <Mail className="w-4 h-4 text-emerald-400" />
                  Parent/Guardian Email
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  {(emailSubjectDirty || emailBodyDirty) && (
                    <button
                      type="button"
                      onClick={() => {
                        setEmailSubjectDirty(false);
                        setEmailBodyDirty(false);
                        setEmailSubjectDraft(generated.emailSubject);
                        setEmailBodyDraft(generated.emailBody);
                      }}
                      className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold rounded-lg border border-slate-700 flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset Draft
                    </button>
                  )}
                  <a
                    href={gmailComposeHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs rounded-xl flex items-center gap-1.5 whitespace-nowrap"
                    title="Open pre-filled email compose window in Gmail"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open in Gmail
                  </a>
                  <a
                    href={mailtoHref}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl border border-slate-700 flex items-center gap-1.5 whitespace-nowrap"
                    title="Open in your device's default mail app"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Mail App
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(
                        'emailBody',
                        emailBodyDraft,
                        `Copied Parent/Guardian email for ${resolvedStudentName}`
                      )
                    }
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold text-xs rounded-xl border border-slate-700 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    {copiedKey === 'emailBody' ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Copied Email
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-3.5 h-3.5" />
                        Copy Email
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Parent/Guardian Email Address (Auto-filled from Student Info when available) */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="ref-email-to"
                    className="text-[11px] font-semibold text-slate-400"
                  >
                    Parent/Guardian Email Address
                  </label>
                  <div className="flex items-center gap-2 text-[11px]">
                    {syncedGuardianEmails.length > 0 ? (
                      <>
                        <span className="text-emerald-400 font-semibold">
                          Auto-filled from Student Info
                        </span>
                        {parentEmailTo.trim() !== syncedGuardianEmailJoined && (
                          <button
                            type="button"
                            onClick={() => handleParentEmailToChange(syncedGuardianEmailJoined, false)}
                            className="text-amber-300 hover:text-amber-200 font-bold underline cursor-pointer"
                          >
                            Use Saved Email
                          </button>
                        )}
                      </>
                    ) : activeStudent && onOpenStudentInfo ? (
                      <button
                        type="button"
                        onClick={() => onOpenStudentInfo(activeStudent)}
                        className="text-amber-300 hover:text-amber-200 font-semibold underline cursor-pointer"
                      >
                        No email saved in Student Info · Add one
                      </button>
                    ) : null}
                  </div>
                </div>
                <input
                  id="ref-email-to"
                  type="text"
                  value={parentEmailTo}
                  onChange={(e) => handleParentEmailToChange(e.target.value, true)}
                  placeholder="guardian@example.com"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
                {activeStudent?.guardians && activeStudent.guardians.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
                    <span className="text-slate-400 font-semibold">Student Info contacts:</span>
                    {syncedGuardianEmails.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleParentEmailToChange(syncedGuardianEmailJoined, false)}
                        className={`px-2 py-0.5 rounded-lg border transition-colors cursor-pointer font-mono-tabular ${
                          parentEmailTo.trim() === syncedGuardianEmailJoined
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 font-bold'
                            : 'bg-slate-950 hover:bg-slate-800 border-slate-700 text-slate-300'
                        }`}
                      >
                        All ({syncedGuardianEmails.length})
                      </button>
                    )}
                    {activeStudent.guardians.map((g, idx) => (
                      <button
                        key={`${g.name}_${idx}`}
                        type="button"
                        onClick={() => {
                          if (g.email) {
                            handleParentEmailToChange(
                              g.email.trim(),
                              g.email.trim() !== syncedGuardianEmailJoined
                            );
                          }
                        }}
                        disabled={!g.email}
                        title={g.phone ? `${g.name} · ${g.phone}` : g.name}
                        className={`px-2 py-0.5 rounded-lg border text-left transition-colors ${
                          g.email
                            ? parentEmailTo.trim().toLowerCase() === g.email.trim().toLowerCase()
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 font-bold cursor-pointer'
                              : 'bg-slate-950 hover:bg-slate-800 border-slate-700 text-slate-300 cursor-pointer'
                            : 'bg-slate-950/40 border-slate-800 text-slate-500 cursor-default'
                        }`}
                      >
                        {g.name}
                        {g.email ? ` (${g.email})` : ' (no email)'}
                        {g.phone ? ` · ${g.phone}` : ''}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Email Subject Row */}
              <div className="space-y-1">
                <label
                  htmlFor="ref-email-subject"
                  className="text-[11px] font-semibold text-slate-400 block"
                >
                  Email Subject
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="ref-email-subject"
                    type="text"
                    value={emailSubjectDraft}
                    onChange={(e) => {
                      setEmailSubjectDirty(true);
                      setEmailSubjectDraft(e.target.value);
                    }}
                    className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy('emailSubject', emailSubjectDraft, 'Copied email subject!')
                    }
                    className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl border border-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'emailSubject' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-3.5 h-3.5" />
                        <span>Copy Subject</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Email Body Textarea */}
              <div className="space-y-1">
                <label
                  htmlFor="ref-email-body"
                  className="text-[11px] font-semibold text-slate-400 block"
                >
                  Email Body (Editable)
                </label>
                <textarea
                  id="ref-email-body"
                  rows={outputView === 'email' ? 18 : 12}
                  value={emailBodyDraft}
                  onChange={(e) => {
                    setEmailBodyDirty(true);
                    setEmailBodyDraft(e.target.value);
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-xs text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-amber-400 font-sans"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
