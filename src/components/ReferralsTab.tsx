import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  ExternalLink,
  IdCard,
  Mail,
  MessageSquare,
  Phone,
  RotateCcw,
  Search,
  SlidersHorizontal,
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
const PARENT_PHONE_STORAGE_KEY = 'tiger_parent_phones_v1';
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

type RosterQuickFilter = 'all' | 'tardy' | 'absent' | 'max_passes' | 'has_email' | 'has_phone';

interface GuardianPhoneOption {
  guardianName: string;
  typeLabel: string;
  display: string;
  dialable: string;
  isMobile: boolean;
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

function mapPhoneTypeLabel(prefix: string): { label: string; isMobile: boolean } {
  const clean = prefix.trim().toLowerCase();
  if (!clean) return { label: '', isMobile: false };
  if (clean === 'c' || clean === 'cell' || clean === 'm' || clean === 'mobile') {
    return { label: 'Cell', isMobile: true };
  }
  if (clean === 'wk' || clean === 'work') return { label: 'Work', isMobile: false };
  if (clean === 'h' || clean === 'home') return { label: 'Home', isMobile: false };
  if (clean === 'oth' || clean === 'other') return { label: 'Other', isMobile: false };
  if (clean === 'p' || clean === 'phone') return { label: 'Phone', isMobile: false };
  return { label: prefix.trim(), isMobile: false };
}

function formatCleanPhoneNumber(rawPhone: string): { display: string; dialable: string } {
  const stripped = rawPhone.trim();
  const digitsOnly = stripped.replace(/\D/g, '');
  if (digitsOnly.length === 10) {
    return {
      display: `(${digitsOnly.slice(0, 3)}) ${digitsOnly.slice(3, 6)}-${digitsOnly.slice(6)}`,
      dialable: digitsOnly,
    };
  }
  if (digitsOnly.length === 11 && digitsOnly.startsWith('1')) {
    const ten = digitsOnly.slice(1);
    return {
      display: `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`,
      dialable: `+1${ten}`,
    };
  }
  return {
    display: stripped,
    dialable:
      digitsOnly.length >= 7 ? (stripped.startsWith('+') ? `+${digitsOnly}` : digitsOnly) : '',
  };
}

function formatE164PhoneNumber(rawPhone: string): string {
  const digitsOnly = rawPhone.trim().replace(/\D/g, '');
  if (digitsOnly.length === 10) return `+1${digitsOnly}`;
  if (digitsOnly.length === 11 && digitsOnly.startsWith('1')) return `+${digitsOnly}`;
  if (digitsOnly.length >= 7) return `+${digitsOnly}`;
  return '';
}

function getUniqueGuardianPhones(student?: StudentDoc): GuardianPhoneOption[] {
  if (!student?.guardians || student.guardians.length === 0) return [];
  const seen = new Set<string>();
  const results: GuardianPhoneOption[] = [];

  for (const guardian of student.guardians) {
    const rawField = (guardian.phone || '').trim();
    if (!rawField) continue;

    const segments = rawField
      .split(/[\n;|·/]+|,\s*(?=(?:[A-Za-z]+\s*:|(?:\+?1[\s.\-]?)?(?:\(\d{3}\)|\d{3})))/)
      .map((s) => s.trim())
      .filter(Boolean);

    for (const seg of segments) {
      const prefixMatch = /^([A-Za-z]+)\s*:\s*(.+)$/.exec(seg);
      const { label, isMobile } = prefixMatch
        ? mapPhoneTypeLabel(prefixMatch[1])
        : { label: '', isMobile: false };
      const rawNumber = prefixMatch ? prefixMatch[2].trim() : seg;
      const { display, dialable } = formatCleanPhoneNumber(rawNumber);
      if (!display) continue;
      const dedupeKey = dialable.replace(/^\+1/, '') || display.toLowerCase();
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      results.push({
        guardianName: guardian.name || 'Parent/Guardian',
        typeLabel: label,
        display,
        dialable: dialable || display,
        isMobile,
      });
    }
  }

  return results.sort((a, b) => Number(b.isMobile) - Number(a.isMobile));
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

  const [showGuidelines, setShowGuidelines] = useState(false);
  const [showOptionalDetails, setShowOptionalDetails] = useState(false);
  const [outputView, setOutputView] = useState<'all' | 'referral' | 'email' | 'text'>('all');

  // Editable draft overrides
  const [titleDraft, setTitleDraft] = useState('');
  const [titleDirty, setTitleDirty] = useState(false);
  const [referralDraft, setReferralDraft] = useState('');
  const [referralDirty, setReferralDirty] = useState(false);
  const [emailSubjectDraft, setEmailSubjectDraft] = useState('');
  const [emailSubjectDirty, setEmailSubjectDirty] = useState(false);
  const [emailBodyDraft, setEmailBodyDraft] = useState('');
  const [emailBodyDirty, setEmailBodyDirty] = useState(false);
  const [textDraft, setTextDraft] = useState('');
  const [textDirty, setTextDirty] = useState(false);

  const [parentEmailTo, setParentEmailTo] = useState('');
  const [parentEmailDirty, setParentEmailDirty] = useState(false);
  const [parentPhoneTo, setParentPhoneTo] = useState('');
  const [parentPhoneDirty, setParentPhoneDirty] = useState(false);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  const applyStudentContext = (
    matchedStudent: StudentDoc | undefined,
    overrideInfractions?: InfractionType[],
    overrideOccurrence?: number,
    explicitCustomName?: string
  ) => {
    const studentCohorts = readStorageMap(STUDENT_COHORT_STORAGE_KEY);
    const sectionCohorts = readStorageMap(SECTION_COHORT_STORAGE_KEY);
    const parentEmails = readStorageMap(PARENT_EMAIL_STORAGE_KEY);
    const parentPhones = readStorageMap(PARENT_PHONE_STORAGE_KEY);

    if (matchedStudent) {
      setSelectedStudentId(matchedStudent.id);
      setManualStudentName('');

      const syncedList = getUniqueGuardianEmails(matchedStudent);
      const fallbackEmail = parentEmails[matchedStudent.id] || '';
      setParentEmailTo(syncedList.length > 0 ? syncedList.join(', ') : fallbackEmail);
      setParentEmailDirty(false);

      const syncedPhones = getUniqueGuardianPhones(matchedStudent);
      const fallbackPhone = parentPhones[matchedStudent.id] || '';
      setParentPhoneTo(syncedPhones.length > 0 ? syncedPhones[0].display : fallbackPhone);
      setParentPhoneDirty(false);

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
      setParentPhoneTo('');
      setParentPhoneDirty(false);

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
    setTextDirty(false);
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

  const syncedGuardianPhones = useMemo(
    () => getUniqueGuardianPhones(activeStudent),
    [activeStudent]
  );
  const primarySyncedPhone = syncedGuardianPhones[0]?.display || '';

  useEffect(() => {
    if (!activeStudent || parentEmailDirty) return;
    if (syncedGuardianEmailJoined) {
      setParentEmailTo(syncedGuardianEmailJoined);
    } else {
      const parentEmails = readStorageMap(PARENT_EMAIL_STORAGE_KEY);
      setParentEmailTo(parentEmails[activeStudent.id] || '');
    }
  }, [activeStudent, syncedGuardianEmailJoined, parentEmailDirty]);

  useEffect(() => {
    if (!activeStudent || parentPhoneDirty) return;
    if (primarySyncedPhone) {
      setParentPhoneTo(primarySyncedPhone);
    } else {
      const parentPhones = readStorageMap(PARENT_PHONE_STORAGE_KEY);
      setParentPhoneTo(parentPhones[activeStudent.id] || '');
    }
  }, [activeStudent, primarySyncedPhone, parentPhoneDirty]);

  const guardianContactMap = useMemo(() => {
    const map = new Map<string, { emails: string[]; phones: GuardianPhoneOption[] }>();
    for (const st of sortedStudents) {
      map.set(st.id, {
        emails: getUniqueGuardianEmails(st),
        phones: getUniqueGuardianPhones(st),
      });
    }
    return map;
  }, [sortedStudents]);

  const filteredQuickStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return sortedStudents.filter((st) => {
      if (q && !st.name.toLowerCase().includes(q)) return false;
      if (quickFilter === 'tardy') return st.attendanceStatus === 'tardy';
      if (quickFilter === 'absent') {
        return st.attendanceStatus === 'absent' || !st.present;
      }
      if (quickFilter === 'max_passes') return st.passesUsed >= maxPasses;
      if (quickFilter === 'has_email') return (guardianContactMap.get(st.id)?.emails.length || 0) > 0;
      if (quickFilter === 'has_phone') return (guardianContactMap.get(st.id)?.phones.length || 0) > 0;
      return true;
    });
  }, [sortedStudents, studentSearch, quickFilter, maxPasses, guardianContactMap]);

  const filterCounts = useMemo(
    () => ({
      all: sortedStudents.length,
      tardy: sortedStudents.filter((s) => s.attendanceStatus === 'tardy').length,
      absent: sortedStudents.filter((s) => s.attendanceStatus === 'absent' || !s.present).length,
      max_passes: sortedStudents.filter((s) => s.passesUsed >= maxPasses).length,
      has_email: sortedStudents.filter((s) => (guardianContactMap.get(s.id)?.emails.length || 0) > 0).length,
      has_phone: sortedStudents.filter((s) => (guardianContactMap.get(s.id)?.phones.length || 0) > 0).length,
    }),
    [sortedStudents, maxPasses, guardianContactMap]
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

  useEffect(() => {
    if (!textDirty) setTextDraft(generated.textMessage);
  }, [generated.textMessage, textDirty]);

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

  const handleParentPhoneToChange = (nextPhone: string, markDirty = true) => {
    setParentPhoneDirty(markDirty);
    setParentPhoneTo(nextPhone);
    if (activeStudent) {
      writeStorageValue(PARENT_PHONE_STORAGE_KEY, activeStudent.id, nextPhone);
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
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedKey(key);
      onCopied?.(toastMsg);
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
      copyTimeoutRef.current = window.setTimeout(() => {
        copyTimeoutRef.current = null;
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2200);
    } else {
      onCopied?.('Copy blocked by browser — select the text box and press Ctrl+C');
    }
  };

  const relevantInterventions = SETTING_RESPONSE_OPTIONS.filter(
    (opt) =>
      opt.categories.includes('all') ||
      opt.categories.some((cat) => cat !== 'all' && infractions.includes(cat))
  );

  const hasSettingResponseDocumented =
    selectedResponseIds.length > 0 || customIntervention.trim().length > 0;

  const effectiveRecipientEmail =
    parentEmailTo.trim() || syncedGuardianEmailJoined;

  const effectiveRecipientPhone =
    parentPhoneTo.trim() || primarySyncedPhone;
  const smsRecipientDigits = formatCleanPhoneNumber(effectiveRecipientPhone).dialable;
  const smsHref = `sms:${encodeURIComponent(smsRecipientDigits)}?body=${encodeURIComponent(
    textDraft
  )}`;

  const googleVoiceE164 = formatE164PhoneNumber(effectiveRecipientPhone);
  const googleVoiceMessagesParams = new URLSearchParams();
  if (teacherEmail.trim()) {
    googleVoiceMessagesParams.set('authuser', teacherEmail.trim());
  }
  const googleVoiceQuery = googleVoiceMessagesParams.toString();
  const googleVoiceHref = `https://voice.google.com/messages${
    googleVoiceQuery ? `?${googleVoiceQuery}` : ''
  }`;

  const googleVoiceThreadParams = new URLSearchParams();
  if (googleVoiceE164) {
    googleVoiceThreadParams.set('itemId', `t.${googleVoiceE164}`);
  }
  if (teacherEmail.trim()) {
    googleVoiceThreadParams.set('authuser', teacherEmail.trim());
  }
  const googleVoiceThreadHref = `https://voice.google.com/messages?${googleVoiceThreadParams.toString()}`;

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
    <section className="space-y-6">
      {/* Calm Header & Quick Filter Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-bold text-xl text-white tracking-tight">
              Referrals, Emails &amp; Text Messages
            </h2>
            <p className="text-sm text-slate-400 mt-1 tabular-nums">
              {section?.name || 'Class Period'} ·{' '}
              <span className="text-slate-200 font-semibold">{resolvedStudentName}</span> · Cohort{' '}
              {cohort || '2030'} · {formatOrdinal(occurrence)} occurrence
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {activeStudent && onOpenStudentInfo && (
              <button
                type="button"
                onClick={() => onOpenStudentInfo(activeStudent)}
                className="min-h-[40px] px-3.5 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-xl text-sm font-semibold flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
              >
                <IdCard className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Student Info</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowGuidelines((v) => !v)}
              aria-expanded={showGuidelines}
              className="min-h-[40px] px-3.5 bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-200 rounded-xl text-sm font-semibold flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
            >
              <BookOpen className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Discipline Reminders</span>
              {showGuidelines ? (
                <ChevronUp className="w-4 h-4 text-slate-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400" />
              )}
            </button>
          </div>
        </div>

        {/* Collapsible Discipline & Referral Reminders (closed by default) */}
        {showGuidelines && (
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 text-sm space-y-2.5">
            <div className="font-semibold text-amber-300">
              Discipline &amp; Referral Reminders
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-slate-300 leading-relaxed text-xs sm:text-sm">
              <div>
                <span className="font-bold text-white">1. Referral Titles:</span> Include
                student&apos;s name, cohort, and brief context (e.g.,{' '}
                <span className="text-amber-300 font-mono-tabular">
                  2030 J.Doe Tardy to Class
                </span>
                ).
              </div>
              <div>
                <span className="font-bold text-white">2. Setting-Level Responses:</span> Document
                classroom interventions before submitting. Class 1 referrals may be returned if
                steps are missing.
              </div>
              <div>
                <span className="font-bold text-white">3. SCOC Reference:</span> Updated SCOC Cheat
                Sheet coming soon for staff reference when logging infractions.
              </div>
            </div>
          </div>
        )}

        {/* Quick Filter & Search Strip */}
        <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-xl">
            {(
              [
                { id: 'all', label: `All (${filterCounts.all})` },
                { id: 'tardy', label: `Tardy (${filterCounts.tardy})` },
                { id: 'absent', label: `Absent (${filterCounts.absent})` },
                { id: 'max_passes', label: `Max Passes (${filterCounts.max_passes})` },
                { id: 'has_email', label: `Has Email (${filterCounts.has_email})` },
                { id: 'has_phone', label: `Has Phone (${filterCounts.has_phone})` },
              ] as Array<{ id: RosterQuickFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setQuickFilter(tab.id)}
                className={`min-h-[36px] px-3 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer font-mono-tabular ${
                  quickFilter === tab.id
                    ? 'bg-amber-400 text-black font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              placeholder="Filter student list..."
              aria-label="Filter student list"
              className="w-full min-h-[40px] bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>
        </div>
      </div>

      {/* Main Two-Column Generator & Live Editable Output */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Core Controls + Collapsible Optional Details + Interventions */}
        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6">
          {/* Student & Cohort */}
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1.5">
                <label
                  htmlFor="ref-student-select"
                  className="text-sm font-semibold text-slate-200 block"
                >
                  Student
                </label>
                <select
                  id="ref-student-select"
                  value={selectedStudentId}
                  onChange={(e) => handleStudentSelectChange(e.target.value)}
                  className="w-full min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm font-semibold text-white focus:outline-none focus:ring-2 focus:ring-amber-400 cursor-pointer"
                >
                  {filteredQuickStudents.map((st) => {
                    const hasEmail = getUniqueGuardianEmails(st).length > 0;
                    const hasPhone = getUniqueGuardianPhones(st).length > 0;
                    const contactSummary =
                      hasEmail && hasPhone
                        ? ' · Email & Phone'
                        : hasEmail
                        ? ' · Email'
                        : hasPhone
                        ? ' · Phone'
                        : '';
                    return (
                      <option key={st.id} value={st.id}>
                        {st.name}
                        {st.attendanceStatus === 'tardy' ? ' (Tardy)' : ''}
                        {st.attendanceStatus === 'absent' || !st.present ? ' (Absent)' : ''}
                        {st.passesUsed > 0 ? ` · ${st.passesUsed}/${maxPasses} passes` : ''}
                        {contactSummary}
                      </option>
                    );
                  })}
                  {activeStudent &&
                    !filteredQuickStudents.some((st) => st.id === activeStudent.id) && (
                      <option value={activeStudent.id}>{activeStudent.name}</option>
                    )}
                  <option value="__custom__">+ Custom Student Name…</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="ref-cohort-input"
                  className="text-sm font-semibold text-slate-200 block"
                >
                  Cohort
                </label>
                <input
                  id="ref-cohort-input"
                  type="text"
                  value={cohort}
                  onChange={(e) => handleCohortChange(e.target.value)}
                  maxLength={12}
                  placeholder="2030"
                  className="w-full min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm font-mono-tabular font-bold text-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>
            </div>

            {selectedStudentId === '__custom__' && (
              <input
                type="text"
                value={manualStudentName}
                onChange={(e) => setManualStudentName(e.target.value)}
                placeholder="Enter student full name (e.g. Jordan Doe)..."
                aria-label="Custom student name"
                className="w-full min-h-[42px] bg-slate-950 border border-amber-400/70 rounded-xl px-3.5 py-2 text-sm font-semibold text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            )}

            {(quickFilter !== 'all' || studentSearch.trim().length > 0) &&
              filteredQuickStudents.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {filteredQuickStudents.slice(0, 10).map((st) => {
                    const isSelected = st.id === selectedStudentId;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => handleStudentSelectChange(st.id)}
                        className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                          isSelected
                            ? 'bg-amber-400 text-black border-amber-300 font-bold'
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
              <span className="text-xs text-slate-400 mr-1">Quick Cohort:</span>
              {COHORT_PRESETS.map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => handleCohortChange(yr)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-mono-tabular font-semibold border transition-colors cursor-pointer ${
                    cohort === yr
                      ? 'bg-amber-400 text-black border-amber-300 font-bold'
                      : 'bg-slate-950 hover:bg-slate-800 text-slate-300 border-slate-800'
                  }`}
                >
                  {yr}
                </button>
              ))}
            </div>
          </div>

          {/* Infraction Selection */}
          <div className="space-y-3 pt-5 border-t border-slate-800">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-200">Infraction Reason(s)</span>
              <span className="text-xs text-slate-400">Select one or more</span>
            </div>
            <div className="grid grid-cols-1 gap-2.5">
              {INFRACTION_OPTIONS.map((opt) => {
                const active = infractions.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleInfraction(opt.id)}
                    aria-pressed={active}
                    className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                      active
                        ? 'bg-amber-400/10 border-amber-400 text-white'
                        : 'bg-slate-950/70 hover:bg-slate-950 border-slate-800 text-slate-300'
                    }`}
                  >
                    <div>
                      <div
                        className={`text-sm font-bold ${
                          active ? 'text-amber-300' : 'text-slate-100'
                        }`}
                      >
                        {opt.label}
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                        {opt.description}
                      </p>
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

          {/* Occurrence & Referral Level */}
          <div className="space-y-4 pt-5 border-t border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-200">Occurrence</span>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setOccurrence(num)}
                    className={`min-h-[38px] px-3 rounded-lg text-xs sm:text-sm font-mono-tabular font-bold border transition-colors cursor-pointer ${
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
                  className="w-14 min-h-[38px] bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-center text-sm font-mono-tabular font-bold text-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="ref-class-level"
                className="text-sm font-semibold text-slate-200 block"
              >
                Referral Level
              </label>
              <select
                id="ref-class-level"
                value={classLevel}
                onChange={(e) => setClassLevel(e.target.value as ReferralClassLevel)}
                className="w-full min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm font-semibold text-white focus:outline-none focus:ring-2 focus:ring-amber-400 cursor-pointer"
              >
                <option value="Class 1">Class 1</option>
                <option value="Class 2">Class 2</option>
                <option value="Admin Follow-Up">Admin Follow-Up</option>
              </select>
            </div>

            {infractions.includes('bathroom') && activeStudent && (
              <label className="flex items-start gap-3 bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs sm:text-sm text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includePassStats}
                  onChange={(e) => setIncludePassStats(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-amber-400 mt-0.5 cursor-pointer shrink-0"
                />
                <span className="font-mono-tabular">
                  Include live pass stats ({passStats.passesUsed}/{maxPasses} used ·{' '}
                  {passStats.totalTrips} logged trips)
                </span>
              </label>
            )}

            {/* Collapsible Optional Details */}
            <div>
              <button
                type="button"
                onClick={() => setShowOptionalDetails((v) => !v)}
                aria-expanded={showOptionalDetails}
                className="w-full min-h-[40px] px-3.5 py-2 bg-slate-950 hover:bg-slate-800 border border-slate-800 rounded-xl text-sm font-semibold text-slate-200 flex items-center justify-between cursor-pointer transition-colors"
              >
                <span className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Optional Details (Date, SCOC, Notes, Signature)</span>
                </span>
                {showOptionalDetails ? (
                  <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </button>

              {showOptionalDetails && (
                <div className="mt-3 space-y-3.5 bg-slate-950 border border-slate-800 rounded-xl p-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label
                        htmlFor="ref-scoc-code"
                        className="text-xs font-semibold text-slate-300 block"
                      >
                        SCOC Reference
                      </label>
                      <input
                        id="ref-scoc-code"
                        type="text"
                        value={scocCode}
                        onChange={(e) => setScocCode(e.target.value)}
                        placeholder="e.g. 1A"
                        maxLength={40}
                        className="w-full min-h-[40px] bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="ref-date"
                        className="text-xs font-semibold text-slate-300 block"
                      >
                        Incident Date
                      </label>
                      <input
                        id="ref-date"
                        type="date"
                        value={incidentDate}
                        onChange={(e) => setIncidentDate(e.target.value)}
                        className="w-full min-h-[40px] bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-sm font-mono-tabular text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                      />
                    </div>
                  </div>

                  {infractions.includes('tardy') && (
                    <div className="space-y-1">
                      <label
                        htmlFor="ref-mins-late"
                        className="text-xs font-semibold text-slate-300 block"
                      >
                        Minutes Late
                      </label>
                      <input
                        id="ref-mins-late"
                        type="number"
                        min={1}
                        max={90}
                        value={minutesLate}
                        onChange={(e) => setMinutesLate(e.target.value)}
                        placeholder="e.g. 8"
                        className="w-32 min-h-[40px] bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-sm font-mono-tabular text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                      />
                    </div>
                  )}

                  <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeOccurrenceInTitle}
                      onChange={(e) => setIncludeOccurrenceInTitle(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-amber-400 cursor-pointer"
                    />
                    <span>Include occurrence # in referral title</span>
                  </label>

                  <div className="space-y-1">
                    <label
                      htmlFor="ref-extra-context"
                      className="text-xs font-semibold text-slate-300 block"
                    >
                      Additional Context Note (keep gender-neutral)
                    </label>
                    <textarea
                      id="ref-extra-context"
                      rows={2}
                      value={additionalContext}
                      onChange={(e) => setAdditionalContext(e.target.value)}
                      placeholder="Objective details (e.g. arrived at 9:04 AM during guided practice)..."
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="ref-teacher-sign"
                      className="text-xs font-semibold text-slate-300 block"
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
                      className="w-full min-h-[40px] bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-sm font-semibold text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Setting-Level Responses */}
          <div className="space-y-3 pt-5 border-t border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-white">
                Setting-Level Responses
              </span>
              <span className="text-xs font-mono-tabular text-amber-300 font-semibold">
                {selectedResponseIds.length + (customIntervention.trim() ? 1 : 0)} selected
              </span>
            </div>

            {!hasSettingResponseDocumented && (
              <div className="bg-rose-950/35 border border-rose-500/60 rounded-xl p-3 text-xs sm:text-sm text-rose-200 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>
                  Document at least 1 setting-level response so this Class 1 referral is not
                  returned.
                </span>
              </div>
            )}

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {relevantInterventions.map((opt) => {
                const checked = selectedResponseIds.includes(opt.id);
                return (
                  <label
                    key={opt.id}
                    className={`flex items-start gap-3 p-3 rounded-xl border text-xs sm:text-sm cursor-pointer transition-colors ${
                      checked
                        ? 'bg-slate-950 border-amber-400/60 text-slate-100'
                        : 'bg-slate-950/50 border-slate-800 text-slate-400 hover:text-slate-200'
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
              aria-label="Custom classroom intervention"
              className="w-full min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>
        </div>

        {/* Right Column: Live Editable Referral & Parent Email */}
        <div className="lg:col-span-7 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Output view"
              className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-xl"
            >
              <button
                type="button"
                role="tab"
                aria-selected={outputView === 'all'}
                onClick={() => setOutputView('all')}
                className={`min-h-[38px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  outputView === 'all'
                    ? 'bg-amber-400 text-black font-bold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                All Outputs
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={outputView === 'referral'}
                onClick={() => setOutputView('referral')}
                className={`min-h-[38px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  outputView === 'referral'
                    ? 'bg-amber-400 text-black font-bold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Admin Referral
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={outputView === 'email'}
                onClick={() => setOutputView('email')}
                className={`min-h-[38px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  outputView === 'email'
                    ? 'bg-amber-400 text-black font-bold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Parent Email
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={outputView === 'text'}
                onClick={() => setOutputView('text')}
                className={`min-h-[38px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  outputView === 'text'
                    ? 'bg-amber-400 text-black font-bold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Text Message
              </button>
            </div>

            <span className="text-xs sm:text-sm text-slate-400">
              Gender-neutral (they/them) · Generic Parent/Guardian greeting
            </span>
          </div>

          {/* 1. Admin Referral Output */}
          {(outputView === 'all' || outputView === 'referral') && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-bold text-lg text-white">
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
                      className="min-h-[40px] px-3.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs sm:text-sm font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset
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
                    className="min-h-[40px] px-4 bg-amber-400 hover:bg-amber-300 text-black font-bold text-sm rounded-xl flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
                  >
                    {copiedKey === 'referralBody' ? (
                      <>
                        <Check className="w-4 h-4 shrink-0" />
                        Copied Referral
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-4 h-4 shrink-0" />
                        Copy Full Referral
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="ref-output-title"
                  className="text-xs font-semibold text-slate-300 block"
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
                    className="flex-1 min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm font-bold text-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy('referralTitle', titleDraft, 'Copied referral title!')
                    }
                    className="min-h-[42px] px-3.5 bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-xs sm:text-sm rounded-xl flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'referralTitle' ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-4 h-4" />
                        <span>Copy Title</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="ref-output-body"
                  className="text-xs font-semibold text-slate-300 block"
                >
                  Referral Narrative &amp; Setting-Level Responses
                </label>
                <textarea
                  id="ref-output-body"
                  rows={outputView === 'referral' ? 18 : 11}
                  value={referralDraft}
                  onChange={(e) => {
                    setReferralDirty(true);
                    setReferralDraft(e.target.value);
                  }}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3.5 text-sm text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-amber-400 font-sans"
                />
              </div>
            </div>
          )}

          {/* 2. Parent/Guardian Email Output */}
          {(outputView === 'all' || outputView === 'email') && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-bold text-lg text-white">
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
                      className="min-h-[40px] px-3.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs sm:text-sm font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset
                    </button>
                  )}
                  <a
                    href={gmailComposeHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] px-4 bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-sm rounded-xl flex items-center gap-2 whitespace-nowrap transition-colors"
                    title="Open pre-filled email compose window in Gmail"
                  >
                    <ExternalLink className="w-4 h-4 shrink-0" />
                    Open in Gmail
                  </a>
                  <a
                    href={mailtoHref}
                    className="min-h-[40px] px-3.5 bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-xs sm:text-sm rounded-xl flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    title="Open in your device's default mail app"
                  >
                    <Mail className="w-4 h-4 shrink-0" />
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
                    className="min-h-[40px] px-3.5 bg-slate-800 hover:bg-slate-700 text-emerald-300 font-semibold text-xs sm:text-sm rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                  >
                    {copiedKey === 'emailBody' ? (
                      <>
                        <Check className="w-4 h-4 shrink-0" />
                        Copied Email
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-4 h-4 shrink-0" />
                        Copy Email
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="ref-email-to"
                    className="text-xs font-semibold text-slate-300"
                  >
                    Recipient Email
                  </label>
                  <div className="flex items-center gap-2 text-xs">
                    {syncedGuardianEmails.length > 0 ? (
                      <>
                        <span className="text-emerald-400 font-medium">
                          Synced from Student Info
                        </span>
                        {parentEmailTo.trim() !== syncedGuardianEmailJoined && (
                          <button
                            type="button"
                            onClick={() => handleParentEmailToChange(syncedGuardianEmailJoined, false)}
                            className="text-amber-300 hover:text-amber-200 font-semibold underline cursor-pointer"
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
                        Add guardian email in Student Info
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
                  className="w-full min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
                {activeStudent?.guardians && activeStudent.guardians.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    <span className="text-slate-400">Saved contacts:</span>
                    {syncedGuardianEmails.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleParentEmailToChange(syncedGuardianEmailJoined, false)}
                        className={`min-h-[32px] px-2.5 rounded-lg border transition-colors cursor-pointer font-mono-tabular ${
                          parentEmailTo.trim() === syncedGuardianEmailJoined
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 font-bold'
                            : 'bg-slate-950 hover:bg-slate-800 border-slate-800 text-slate-300'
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
                        className={`min-h-[32px] px-2.5 rounded-lg border text-left transition-colors ${
                          g.email
                            ? parentEmailTo.trim().toLowerCase() === g.email.trim().toLowerCase()
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 font-bold cursor-pointer'
                              : 'bg-slate-950 hover:bg-slate-800 border-slate-800 text-slate-300 cursor-pointer'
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

              <div className="space-y-1.5">
                <label
                  htmlFor="ref-email-subject"
                  className="text-xs font-semibold text-slate-300 block"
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
                    className="flex-1 min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-sm font-semibold text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy('emailSubject', emailSubjectDraft, 'Copied email subject!')
                    }
                    className="min-h-[42px] px-3.5 bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-xs sm:text-sm rounded-xl flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'emailSubject' ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-4 h-4" />
                        <span>Copy Subject</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="ref-email-body"
                  className="text-xs font-semibold text-slate-300 block"
                >
                  Email Body
                </label>
                <textarea
                  id="ref-email-body"
                  rows={outputView === 'email' ? 18 : 12}
                  value={emailBodyDraft}
                  onChange={(e) => {
                    setEmailBodyDirty(true);
                    setEmailBodyDraft(e.target.value);
                  }}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3.5 text-sm text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-amber-400 font-sans"
                />
              </div>
            </div>
          )}

          {/* 3. Parent/Guardian Text Message Output */}
          {(outputView === 'all' || outputView === 'text') && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-bold text-lg text-white">
                  Parent/Guardian Text Message
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  {textDirty && (
                    <button
                      type="button"
                      onClick={() => {
                        setTextDirty(false);
                        setTextDraft(generated.textMessage);
                      }}
                      className="min-h-[40px] px-3.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs sm:text-sm font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset
                    </button>
                  )}
                  <a
                    href={googleVoiceHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() =>
                      void handleCopy(
                        'textMessage',
                        textDraft,
                        `Copied text message — paste into Google Voice${
                          effectiveRecipientPhone ? ` for ${effectiveRecipientPhone}` : ''
                        }`
                      )
                    }
                    className="min-h-[40px] px-4 bg-sky-400 hover:bg-sky-300 text-black font-bold text-sm rounded-xl flex items-center gap-2 whitespace-nowrap transition-colors"
                    title="Copy text message and open Google Voice Messages"
                  >
                    <ExternalLink className="w-4 h-4 shrink-0" />
                    Open in Google Voice
                  </a>
                  <a
                    href={smsHref}
                    className="min-h-[40px] px-3.5 bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-xs sm:text-sm rounded-xl flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    title="Open in your device's messaging app"
                  >
                    <MessageSquare className="w-4 h-4 shrink-0 text-sky-400" />
                    Messages App
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(
                        'textMessage',
                        textDraft,
                        `Copied Parent/Guardian text message for ${resolvedStudentName}`
                      )
                    }
                    className="min-h-[40px] px-3.5 bg-slate-800 hover:bg-slate-700 text-sky-300 font-semibold text-xs sm:text-sm rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                  >
                    {copiedKey === 'textMessage' ? (
                      <>
                        <Check className="w-4 h-4 shrink-0" />
                        Copied Text
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-4 h-4 shrink-0" />
                        Copy Text
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="ref-text-phone"
                    className="text-xs font-semibold text-slate-300"
                  >
                    Guardian Phone Number
                  </label>
                  <div className="flex items-center gap-2 text-xs">
                    {syncedGuardianPhones.length > 0 ? (
                      <>
                        <span className="text-sky-400 font-medium">
                          Synced from Student Info
                        </span>
                        {parentPhoneTo.trim() !== primarySyncedPhone && (
                          <button
                            type="button"
                            onClick={() => handleParentPhoneToChange(primarySyncedPhone, false)}
                            className="text-amber-300 hover:text-amber-200 font-semibold underline cursor-pointer"
                          >
                            Use Primary Number
                          </button>
                        )}
                      </>
                    ) : activeStudent && onOpenStudentInfo ? (
                      <button
                        type="button"
                        onClick={() => onOpenStudentInfo(activeStudent)}
                        className="text-amber-300 hover:text-amber-200 font-semibold underline cursor-pointer"
                      >
                        Add guardian phone in Student Info
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="ref-text-phone"
                      type="tel"
                      value={parentPhoneTo}
                      onChange={(e) => handleParentPhoneToChange(e.target.value, true)}
                      placeholder="(216) 555-0199"
                      className="w-full min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-3.5 py-2 text-sm font-mono-tabular font-semibold text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!effectiveRecipientPhone}
                    onClick={() =>
                      void handleCopy(
                        'textPhone',
                        effectiveRecipientPhone,
                        `Copied phone number ${effectiveRecipientPhone}`
                      )
                    }
                    className="min-h-[42px] px-3.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-100 font-semibold text-xs sm:text-sm rounded-xl flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'textPhone' ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-4 h-4" />
                        <span>Copy #</span>
                      </>
                    )}
                  </button>
                  {googleVoiceE164 && (
                    <a
                      href={googleVoiceThreadHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() =>
                        void handleCopy(
                          'textMessage',
                          textDraft,
                          `Copied text message — opening Google Voice thread for ${effectiveRecipientPhone}`
                        )
                      }
                      className="min-h-[42px] px-3.5 bg-slate-800 hover:bg-slate-700 text-sky-300 font-semibold text-xs sm:text-sm rounded-xl flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                      title="Jump directly to an existing Google Voice conversation for this phone number and copy your message"
                    >
                      <ExternalLink className="w-4 h-4 shrink-0" />
                      <span>Voice Thread</span>
                    </a>
                  )}
                </div>

                <p className="text-xs text-slate-400">
                  Clicking Open in Google Voice copies your message to paste. Use Voice Thread if
                  you have messaged this number before, or Copy # for a new conversation.
                </p>

                {syncedGuardianPhones.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    <span className="text-slate-400">Saved numbers:</span>
                    {syncedGuardianPhones.map((item, idx) => {
                      const isActive = parentPhoneTo.trim() === item.display;
                      return (
                        <button
                          key={`${item.dialable}_${idx}`}
                          type="button"
                          onClick={() =>
                            handleParentPhoneToChange(
                              item.display,
                              item.display !== primarySyncedPhone
                            )
                          }
                          className={`min-h-[32px] px-2.5 rounded-lg border text-left transition-colors font-mono-tabular cursor-pointer ${
                            isActive
                              ? 'bg-sky-500/20 border-sky-400 text-sky-200 font-bold'
                              : 'bg-slate-950 hover:bg-slate-800 border-slate-800 text-slate-300'
                          }`}
                        >
                          <span className="font-sans">{item.guardianName}</span>
                          {item.typeLabel ? ` (${item.typeLabel})` : ''}: {item.display}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="ref-text-body"
                    className="text-xs font-semibold text-slate-300 block"
                  >
                    Text Message Body
                  </label>
                  <span className="text-xs font-mono-tabular text-slate-400">
                    {textDraft.length} chars
                  </span>
                </div>
                <textarea
                  id="ref-text-body"
                  rows={outputView === 'text' ? 10 : 5}
                  value={textDraft}
                  onChange={(e) => {
                    setTextDirty(true);
                    setTextDraft(e.target.value);
                  }}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3.5 text-sm text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-amber-400 font-sans"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
