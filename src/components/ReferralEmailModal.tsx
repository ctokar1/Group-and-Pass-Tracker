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
  Mail,
  RotateCcw,
  ShieldAlert,
  X,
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

export interface ReferralModalInitialContext {
  studentId?: string;
  studentName?: string;
  defaultInfractions?: InfractionType[];
  defaultOccurrence?: number;
}

interface ReferralEmailModalProps {
  open: boolean;
  initialContext?: ReferralModalInitialContext | null;
  section: ClassSectionDoc | undefined;
  students: StudentDoc[];
  passLogs: PassLogDoc[];
  maxPasses?: number;
  teacherEmail: string;
  onCopied?: (msg: string) => void;
  onClose: () => void;
}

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

export const ReferralEmailModal: React.FC<ReferralEmailModalProps> = ({
  open,
  initialContext,
  section,
  students,
  passLogs,
  maxPasses = 4,
  teacherEmail,
  onCopied,
  onClose,
}) => {
  const sortedStudents = useMemo(
    () => [...students].sort((a, b) => a.name.localeCompare(b.name)),
    [students]
  );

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

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Initialize state whenever modal opens
  useEffect(() => {
    if (!open) return;

    const studentCohorts = readStorageMap(STUDENT_COHORT_STORAGE_KEY);
    const sectionCohorts = readStorageMap(SECTION_COHORT_STORAGE_KEY);
    const parentEmails = readStorageMap(PARENT_EMAIL_STORAGE_KEY);

    const getSyncedEmails = (st?: StudentDoc) =>
      Array.from(
        new Set(
          (st?.guardians || [])
            .map((g) => g.email?.trim() || '')
            .filter(Boolean)
        )
      ).join(', ');

    const matchedStudent =
      (initialContext?.studentId && sortedStudents.find((s) => s.id === initialContext.studentId)) ||
      sortedStudents[0];

    const initialSid = initialContext?.studentId || matchedStudent?.id || '__custom__';
    setSelectedStudentId(initialSid);
    setManualStudentName(
      initialSid === '__custom__' ? initialContext?.studentName || '' : ''
    );
    setParentEmailTo(
      matchedStudent
        ? parentEmails[matchedStudent.id] || getSyncedEmails(matchedStudent)
        : ''
    );

    const rememberedCohort =
      (matchedStudent && studentCohorts[matchedStudent.id]) ||
      (section?.id && sectionCohorts[section.id]) ||
      '2030';
    setCohort(rememberedCohort);

    const defaultInf: InfractionType[] =
      initialContext?.defaultInfractions && initialContext.defaultInfractions.length > 0
        ? initialContext.defaultInfractions
        : matchedStudent?.attendanceStatus === 'tardy'
        ? ['tardy']
        : matchedStudent && matchedStudent.passesUsed >= maxPasses
        ? ['bathroom']
        : ['tardy'];
    setInfractions(defaultInf);

    const inferredOcc =
      initialContext?.defaultOccurrence && initialContext.defaultOccurrence >= 1
        ? initialContext.defaultOccurrence
        : defaultInf.includes('bathroom') && matchedStudent
        ? Math.max(1, matchedStudent.passesUsed)
        : 1;
    setOccurrence(inferredOcc);

    setIncludeOccurrenceInTitle(false);
    setClassLevel('Class 1');
    setScocCode('');
    setIncidentDate(todayInputValue());
    setMinutesLate('');
    setAdditionalContext('');
    setCustomIntervention('');
    setIncludePassStats(true);

    const defaultResponses = ['private_conference', 'verbal_warning'];
    if (defaultInf.includes('tardy')) defaultResponses.push('tardy_door_greet');
    if (defaultInf.includes('cutting')) defaultResponses.push('cutting_attendance_verify');
    if (defaultInf.includes('bathroom')) defaultResponses.push('bathroom_passing_period');
    setSelectedResponseIds(defaultResponses);

    setTitleDirty(false);
    setReferralDirty(false);
    setEmailSubjectDirty(false);
    setEmailBodyDirty(false);
    setCopiedKey(null);
  }, [open, initialContext, sortedStudents, section?.id, maxPasses]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const activeStudent = useMemo(
    () => sortedStudents.find((s) => s.id === selectedStudentId),
    [sortedStudents, selectedStudentId]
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

  // Sync generated text into drafts when not manually customized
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

  if (!open) return null;

  const toggleInfraction = (id: InfractionType) => {
    setInfractions((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev; // keep at least 1 selected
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
    setSelectedStudentId(nextId);
    const matched = sortedStudents.find((s) => s.id === nextId);
    if (matched) {
      const studentCohorts = readStorageMap(STUDENT_COHORT_STORAGE_KEY);
      const parentEmails = readStorageMap(PARENT_EMAIL_STORAGE_KEY);
      const syncedEmails = Array.from(
        new Set(
          (matched.guardians || [])
            .map((g) => g.email?.trim() || '')
            .filter(Boolean)
        )
      ).join(', ');
      if (studentCohorts[matched.id]) {
        setCohort(studentCohorts[matched.id]);
      }
      setParentEmailTo(parentEmails[matched.id] || syncedEmails);
      if (matched.attendanceStatus === 'tardy') {
        setInfractions(['tardy']);
      } else if (matched.passesUsed >= maxPasses) {
        setInfractions(['bathroom']);
        setOccurrence(Math.max(1, matched.passesUsed));
      }
    } else {
      setParentEmailTo('');
    }
  };

  const handleParentEmailToChange = (nextEmail: string) => {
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

  const mailtoHref = `mailto:${encodeURIComponent(
    parentEmailTo.trim()
  )}?subject=${encodeURIComponent(
    emailSubjectDraft
  )}&body=${encodeURIComponent(emailBodyDraft)}`;

  const gmailParams = new URLSearchParams({
    view: 'cm',
    fs: '1',
    su: emailSubjectDraft,
    body: emailBodyDraft,
  });
  if (parentEmailTo.trim()) {
    gmailParams.set('to', parentEmailTo.trim());
  }
  if (teacherEmail.trim()) {
    gmailParams.set('authuser', teacherEmail.trim());
  }
  const gmailComposeHref = `https://mail.google.com/mail/?${gmailParams.toString()}`;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 rounded-3xl max-w-6xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Modal Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-black text-lg sm:text-xl text-white truncate">
                Referral &amp; Parent Email Generator
              </h3>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400 mt-0.5">
                <span className="truncate">{section?.name || 'Class Period'}</span>
                <span aria-hidden="true">·</span>
                <span className="text-slate-200 font-semibold truncate">{resolvedStudentName}</span>
                <span aria-hidden="true">·</span>
                <span>Cohort {cohort || '2030'}</span>
                <span aria-hidden="true">·</span>
                <span className="text-amber-300 font-semibold">{formatOrdinal(occurrence)} Occurrence</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowGuidelines((v) => !v)}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Discipline Reminders</span>
              {showGuidelines ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl border border-slate-700 cursor-pointer"
              aria-label="Close referral and email generator"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Official Discipline & Referral Reminders */}
        {showGuidelines && (
          <div className="px-4 sm:px-5 py-3 border-b border-slate-800 bg-slate-950/75">
            <div className="border border-amber-500/30 bg-slate-900/70 rounded-xl p-3 text-xs space-y-1.5">
              <div className="font-extrabold text-amber-300 flex items-center gap-1.5">
                <span>📝 Discipline &amp; Referral Reminders</span>
                <span className="text-slate-400 font-medium">
                  · Strengthening consistency and accountability
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-slate-300 leading-relaxed">
                <div>
                  <span className="font-bold text-white">1. Referral Titles:</span> Include student&apos;s name, cohort, and brief context for timely follow-up{' '}
                  <span className="text-amber-300 font-mono-tabular">(e.g. 2030 J.Doe Tardy to Class)</span>.
                </div>
                <div>
                  <span className="font-bold text-white">2. Setting-Level Responses:</span> Implement and document classroom interventions before submitting. Class 1 referrals may be returned without them.
                </div>
                <div>
                  <span className="font-bold text-white">3. SCOC Reference:</span> Updated SCOC Cheat Sheet coming soon for staff reference when logging infractions.
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Two-Column Interactive Workspace */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-800">
          {/* Left Column: Inputs & Setting-Level Responses */}
          <div className="lg:col-span-5 p-4 sm:p-5 space-y-5 overflow-y-auto">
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
                    {sortedStudents.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                        {st.attendanceStatus === 'tardy' ? ' (Tardy)' : ''}
                        {st.passesUsed > 0 ? ` · ${st.passesUsed}/${maxPasses} passes` : ''}
                      </option>
                    ))}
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

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-400 mr-1">
                  Quick Cohort:
                </span>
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
            <div className="space-y-2 pt-3 border-t border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-300">
                  Infraction Reason(s)
                </span>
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
            <div className="space-y-3 pt-3 border-t border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-300">
                  Occurrence Number
                </span>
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

              {/* Context helpers for selected infractions */}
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
                  <span>
                    Include live hall pass stats ({passStats.passesUsed}/{maxPasses} quarter passes used · {passStats.totalTrips} logged trips)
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
            <div className="space-y-2.5 pt-3 border-t border-slate-800">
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
                    Document at least 1 setting-level response so this Class 1 referral is not returned by administration.
                  </span>
                </div>
              )}

              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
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
            <div className="space-y-1 pt-3 border-t border-slate-800">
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
          <div className="lg:col-span-7 p-4 sm:p-5 space-y-4 overflow-y-auto bg-slate-950/35">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-xl text-xs">
                <button
                  type="button"
                  onClick={() => setOutputView('both')}
                  className={`px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                    outputView === 'both'
                      ? 'bg-amber-400 text-black'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  All Outputs
                </button>
                <button
                  type="button"
                  onClick={() => setOutputView('referral')}
                  className={`px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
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
                  className={`px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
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
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-extrabold text-sm text-white flex items-center gap-2">
                    <FileText className="w-4 h-4 text-amber-400" />
                    Admin Discipline Referral
                  </h4>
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
                        className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold rounded-lg border border-slate-700 flex items-center gap-1 cursor-pointer"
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
                      className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-black font-black text-xs rounded-xl flex items-center gap-1.5 cursor-pointer"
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
                        void handleCopy(
                          'referralTitle',
                          titleDraft,
                          'Copied referral title!'
                        )
                      }
                      className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl border border-slate-700 flex items-center gap-1.5 shrink-0 cursor-pointer"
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
                    rows={outputView === 'referral' ? 16 : 10}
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
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-extrabold text-sm text-white flex items-center gap-2">
                    <Mail className="w-4 h-4 text-emerald-400" />
                    Parent/Guardian Email
                  </h4>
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
                        className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold rounded-lg border border-slate-700 flex items-center gap-1 cursor-pointer"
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
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold text-xs rounded-xl border border-slate-700 flex items-center gap-1.5 cursor-pointer"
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

                {/* Optional Parent/Guardian Email Address */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="ref-email-to"
                    className="text-[11px] font-semibold text-slate-400 block"
                  >
                    Parent/Guardian Email Address (optional — or enter in Gmail)
                  </label>
                  <input
                    id="ref-email-to"
                    type="text"
                    value={parentEmailTo}
                    onChange={(e) => handleParentEmailToChange(e.target.value)}
                    placeholder="guardian@example.com"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                  {activeStudent?.guardians && activeStudent.guardians.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
                      <span className="text-slate-400 font-semibold">Saved contacts:</span>
                      {activeStudent.guardians.map((g, idx) => (
                        <button
                          key={`${g.name}_${idx}`}
                          type="button"
                          onClick={() => {
                            if (g.email) handleParentEmailToChange(g.email);
                          }}
                          disabled={!g.email}
                          title={g.phone ? `${g.name} · ${g.phone}` : g.name}
                          className={`px-2 py-0.5 rounded-lg border text-left transition-colors ${
                            g.email
                              ? parentEmailTo === g.email
                                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 font-bold cursor-pointer'
                                : 'bg-slate-950 hover:bg-slate-800 border-slate-700 text-slate-300 cursor-pointer'
                              : 'bg-slate-950/40 border-slate-800 text-slate-500 cursor-default'
                          }`}
                        >
                          {g.name}
                          {g.email ? ` (${g.email})` : ''}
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
                        void handleCopy(
                          'emailSubject',
                          emailSubjectDraft,
                          'Copied email subject!'
                        )
                      }
                      className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl border border-slate-700 flex items-center gap-1.5 shrink-0 cursor-pointer"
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
                    rows={outputView === 'email' ? 16 : 11}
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
      </div>
    </div>
  );
};
