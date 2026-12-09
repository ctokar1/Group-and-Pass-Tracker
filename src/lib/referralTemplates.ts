import type { PassLogDoc, StudentDoc } from '../types/classroom';
import { formatDurationExact } from '../components/StudentHistoryModal';

export type InfractionType = 'tardy' | 'cutting' | 'bathroom';

export type ReferralClassLevel = 'Class 1' | 'Class 2' | 'Admin Follow-Up';

export interface InfractionOption {
  id: InfractionType;
  label: string;
  shortTitleContext: string;
  description: string;
}

export const INFRACTION_OPTIONS: InfractionOption[] = [
  {
    id: 'tardy',
    label: 'Tardy to Class',
    shortTitleContext: 'Tardy to Class',
    description: 'Arriving after the bell or start of instruction without an excused pass.',
  },
  {
    id: 'cutting',
    label: 'Cutting Class',
    shortTitleContext: 'Cutting Class',
    description: 'Missing class unexcused or leaving without permission during the period.',
  },
  {
    id: 'bathroom',
    label: 'Excessive Bathroom Passes',
    shortTitleContext: 'Excessive Bathroom Passes',
    description: 'Frequent or extended restroom trips disrupting instructional time.',
  },
];

export interface SettingResponseOption {
  id: string;
  label: string;
  referralLine: string;
  emailPhrase: string;
  categories: Array<InfractionType | 'all'>;
}

export const SETTING_RESPONSE_OPTIONS: SettingResponseOption[] = [
  {
    id: 'private_conference',
    label: 'Private 1-on-1 restorative check-in & redirection',
    referralLine:
      'Held a private 1-on-1 check-in with the student to redirect behavior and review classroom expectations.',
    emailPhrase: 'held a private 1-on-1 check-in with them to review classroom expectations',
    categories: ['all'],
  },
  {
    id: 'verbal_warning',
    label: 'Verbal warning & explicit review of expectations',
    referralLine:
      'Issued a clear verbal warning and reviewed classroom and building expectations with the student.',
    emailPhrase: 'given them clear verbal reminders about our classroom expectations',
    categories: ['all'],
  },
  {
    id: 'parent_contact',
    label: 'Parent/Guardian outreach attempted / documented',
    referralLine:
      'Contacted Parent/Guardian (email/phone outreach documented) to partner on classroom accountability.',
    emailPhrase: 'reached out to partner with home on supporting their classroom habits',
    categories: ['all'],
  },
  {
    id: 'tardy_door_greet',
    label: 'Door greeting & bell-schedule transition check-in',
    referralLine:
      'Greeted the student at the door, reviewed bell-schedule expectations, and asked about any transition barriers.',
    emailPhrase: 'checked in with them at the door about transition routines between classes',
    categories: ['tardy'],
  },
  {
    id: 'tardy_seating_routine',
    label: 'Assigned prompt entry / seating routine support',
    referralLine:
      'Implemented an entry routine check-in and seat support to help the student settle into warm-up work quickly.',
    emailPhrase: 'put a quick entry routine in place to help them settle into warm-up work',
    categories: ['tardy'],
  },
  {
    id: 'cutting_attendance_verify',
    label: 'Verified building attendance & hallway check',
    referralLine:
      'Verified daily attendance/prior period status and documented unexcused absence from the classroom.',
    emailPhrase: 'verified attendance records for the class period',
    categories: ['cutting'],
  },
  {
    id: 'cutting_makeup_opportunity',
    label: 'Offered missed work recovery & accountability warning',
    referralLine:
      'Provided an opportunity to make up missed instruction and informed the student of Class 1 escalation if repeated.',
    emailPhrase: 'shared how they can catch up on missed instruction and emphasized the importance of being in class',
    categories: ['cutting'],
  },
  {
    id: 'bathroom_pass_log_review',
    label: 'Reviewed live hall pass log & trip duration with student',
    referralLine:
      'Reviewed hall pass usage history and time out of class directly with the student.',
    emailPhrase: 'reviewed their hall pass history and time spent out of class with them',
    categories: ['bathroom'],
  },
  {
    id: 'bathroom_passing_period',
    label: 'Redirected to use passing periods & set pass limits',
    referralLine:
      'Redirected the student to use the restroom during passing periods and reinforced quarter pass limits.',
    emailPhrase: 'reminded them to use passing periods when possible so they do not miss instruction',
    categories: ['bathroom'],
  },
  {
    id: 'bathroom_medical_check',
    label: 'Checked privately for health/nurse support needs',
    referralLine:
      'Checked privately with the student regarding any health or medical concerns and noted nurse pass availability if needed.',
    emailPhrase: 'checked privately with them to ensure there are no health concerns needing nurse support',
    categories: ['bathroom'],
  },
];

export const COHORT_PRESETS = ['2027', '2028', '2029', '2030', '2031'] as const;

export function formatOrdinal(num: number): string {
  const n = Math.max(1, Math.round(Number(num) || 1));
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

/**
 * Formats a student's full name into "F.Last" style for Referral Titles
 * (e.g., "Jordan Doe" -> "J.Doe", "Gissel Dominguez Freire" -> "G.Dominguez Freire").
 */
export function formatReferralTitleName(fullName: string): string {
  const trimmed = fullName.trim();
  if (!trimmed) return 'Student';
  if (trimmed.includes(',')) {
    const [lastRaw, firstRaw] = trimmed.split(',').map((s) => s.trim());
    if (lastRaw && firstRaw) {
      return `${firstRaw.charAt(0).toUpperCase()}.${lastRaw}`;
    }
  }
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return 'Student';
  if (tokens.length === 1) return tokens[0];
  const firstInitial = tokens[0].charAt(0).toUpperCase();
  const lastPart = tokens.slice(1).join(' ');
  return `${firstInitial}.${lastPart}`;
}

export function getStudentFirstName(fullName: string): string {
  const first = fullName.trim().split(/\s+/)[0];
  return first || 'your student';
}

export function deriveTeacherDisplayName(email: string): string {
  const clean = (email || '').trim().toLowerCase();
  if (!clean) return 'Heights High Staff';
  if (clean === 'c_tokar@chuh.org') return 'C. Tokar';
  if (clean === 'j_kravitz@chuh.org') return 'J. Kravitz';
  const local = clean.split('@')[0] || '';
  const parts = local.split(/[._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0].charAt(0).toUpperCase()}. ${
      parts[1].charAt(0).toUpperCase() + parts[1].slice(1)
    }`;
  }
  return local || 'Heights High Staff';
}

export interface StudentPassStats {
  passesUsed: number;
  maxPasses: number;
  totalTrips: number;
  totalSecondsOut: number;
  avgSecondsOut: number;
  isCurrentlyOut: boolean;
}

export function computeStudentPassStats(
  student: StudentDoc | undefined,
  passLogs: PassLogDoc[],
  maxPasses: number
): StudentPassStats {
  if (!student) {
    return {
      passesUsed: 0,
      maxPasses,
      totalTrips: 0,
      totalSecondsOut: 0,
      avgSecondsOut: 0,
      isCurrentlyOut: false,
    };
  }
  const returnedLogs = passLogs.filter(
    (l) => l.studentId === student.id && l.action === 'returned'
  );
  const completedSeconds = returnedLogs.reduce((sum, l) => {
    const s =
      typeof l.durationSeconds === 'number'
        ? l.durationSeconds
        : Math.max(0, Math.round((l.durationMinutes || 0) * 60));
    return sum + s;
  }, 0);
  const activeSeconds =
    student.outTimestamp > 0
      ? Math.max(0, Math.round((Date.now() - student.outTimestamp) / 1000))
      : 0;
  const totalTrips = returnedLogs.length + (student.outTimestamp > 0 ? 1 : 0);
  const totalSecondsOut = completedSeconds + activeSeconds;
  const avgSecondsOut =
    returnedLogs.length > 0 ? Math.round(completedSeconds / returnedLogs.length) : 0;

  return {
    passesUsed: student.passesUsed,
    maxPasses,
    totalTrips,
    totalSecondsOut,
    avgSecondsOut,
    isCurrentlyOut: student.outTimestamp > 0,
  };
}

export interface ReferralGeneratorInput {
  studentName: string;
  cohort: string;
  sectionName: string;
  infractions: InfractionType[];
  occurrence: number;
  includeOccurrenceInTitle: boolean;
  classLevel: ReferralClassLevel;
  scocCode?: string;
  incidentDate: string; // YYYY-MM-DD
  minutesLate?: string;
  additionalContext?: string;
  selectedResponseIds: string[];
  customIntervention?: string;
  includePassStats: boolean;
  passStats?: StudentPassStats;
  teacherSignature: string;
}

export interface GeneratedReferralAndEmail {
  referralTitle: string;
  referralBody: string;
  emailSubject: string;
  emailBody: string;
  textMessage: string;
}

function formatReadableDate(yyyyMmDd: string): string {
  if (!yyyyMmDd) {
    return new Date().toLocaleDateString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }
  const parsed = new Date(`${yyyyMmDd}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return yyyyMmDd;
  return parsed.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function joinListNatural(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

export function generateReferralAndEmail(
  input: ReferralGeneratorInput
): GeneratedReferralAndEmail {
  const safeName = input.studentName.trim() || 'Student Name';
  const firstName = getStudentFirstName(safeName);
  const titleName = formatReferralTitleName(safeName);
  const safeCohort = input.cohort.trim() || '2030';
  const safeSection = input.sectionName.trim() || 'Class Period';
  const activeInfractions: InfractionType[] =
    input.infractions.length > 0 ? input.infractions : ['tardy'];
  const ord = formatOrdinal(input.occurrence);
  const readableDate = formatReadableDate(input.incidentDate);
  const teacherSign = input.teacherSignature.trim() || 'Heights High Staff';

  const contextLabels = activeInfractions.map(
    (id) => INFRACTION_OPTIONS.find((opt) => opt.id === id)?.shortTitleContext || id
  );
  const titleContext = contextLabels.join(' & ');
  const baseTitle = `${safeCohort} ${titleName} ${titleContext}`;
  const referralTitle = input.includeOccurrenceInTitle
    ? `${baseTitle} (${ord} Occurrence)`
    : baseTitle;

  // Build gender-neutral incident narrative sentences
  const incidentSentences: string[] = [];
  const emailDetailParagraphs: string[] = [];

  const hasTardy = activeInfractions.includes('tardy');
  const hasCutting = activeInfractions.includes('cutting');
  const hasBathroom = activeInfractions.includes('bathroom');
  const minsLate = (input.minutesLate || '').trim();

  if (hasTardy) {
    const minsText = minsLate ? ` approximately ${minsLate} minutes after the bell` : ' after the bell';
    incidentSentences.push(
      `${safeName} arrived tardy to ${safeSection}${minsText} without an excused pass. They entered after instruction had begun, disrupting their transition into class and missing opening directions.`
    );
    emailDetailParagraphs.push(
      `Today (${readableDate}), ${safeName} arrived tardy to ${safeSection}${minsText} without an excused pass. Arriving on time helps ensure they do not miss opening directions, warm-up work, and key instruction at the beginning of the period.`
    );
  }

  if (hasCutting) {
    incidentSentences.push(
      `${safeName} did not report to ${safeSection} as scheduled and was marked unexcused (cutting class). They missed the instructional period without authorization or an excused pass.`
    );
    emailDetailParagraphs.push(
      `On ${readableDate}, ${safeName} did not report to ${safeSection} as scheduled and missed class instruction without an excused pass. Being present in class is essential so they stay on track with daily lessons and assignments.`
    );
  }

  if (hasBathroom) {
    const stats = input.passStats;
    const passSummaryClause =
      input.includePassStats && stats
        ? stats.totalTrips > 0
          ? ` Live hall pass records show they have used ${stats.passesUsed} of ${stats.maxPasses} quarter passes (${stats.totalTrips} logged trips totaling ${formatDurationExact(
              stats.totalSecondsOut
            )} out of class${
              stats.avgSecondsOut > 0 ? `, averaging ${formatDurationExact(stats.avgSecondsOut)} per trip` : ''
            }).`
          : ` Live hall pass records show they have used ${stats.passesUsed} of ${stats.maxPasses} allotted quarter passes.`
        : '';

    incidentSentences.push(
      `${safeName} has been requesting excessive/extended restroom passes during ${safeSection}, causing repeated interruptions to their instructional time.${passSummaryClause}`
    );

    const emailPassClause =
      input.includePassStats && stats
        ? stats.totalTrips > 0
          ? ` So far this quarter, they have used ${stats.passesUsed} of ${stats.maxPasses} allotted passes (${stats.totalTrips} trips totaling ${formatDurationExact(
              stats.totalSecondsOut
            )} out of instruction).`
          : ` So far this quarter, they have used ${stats.passesUsed} of ${stats.maxPasses} allotted classroom passes.`
        : '';

    emailDetailParagraphs.push(
      `I also want to share an update regarding ${safeName}'s frequent or extended bathroom pass requests during ${safeSection}.${emailPassClause} Repeated time out of the room impacts their ability to stay engaged with core instruction and group work.`
    );
  }

  incidentSentences.unshift(
    `This referral documents the ${ord} recorded occurrence of ${joinListNatural(contextLabels).toLowerCase()} for ${safeName} (${safeCohort}) on ${readableDate}.`
  );

  if (input.additionalContext && input.additionalContext.trim()) {
    incidentSentences.push(`Additional Context: ${input.additionalContext.trim()}`);
  }

  // Setting-level responses
  const selectedResponses = SETTING_RESPONSE_OPTIONS.filter((opt) =>
    input.selectedResponseIds.includes(opt.id)
  );
  const referralResponseLines = selectedResponses.map((r) => `• ${r.referralLine}`);
  if (input.customIntervention && input.customIntervention.trim()) {
    referralResponseLines.push(`• ${input.customIntervention.trim()}`);
  }

  const scocPart = input.scocCode?.trim() ? ` · SCOC Ref: ${input.scocCode.trim()}` : '';
  const referralBodyLines: string[] = [
    `Referral Title: ${referralTitle}`,
    `Student: ${safeName} (Cohort ${safeCohort})`,
    `Class / Period: ${safeSection}`,
    `Date: ${readableDate}`,
    `Category: ${titleContext} · ${input.classLevel}${scocPart} · ${ord} Occurrence`,
    '',
    'Incident Summary:',
    incidentSentences.join(' '),
    '',
    'Setting-Level Responses Implemented & Documented:',
    ...(referralResponseLines.length > 0
      ? referralResponseLines
      : ['• [Select or enter at least one classroom intervention before submitting Class 1 referral]']),
    '',
    'Follow-Up / Next Steps:',
    `Classroom interventions have been implemented and documented prior to submitting this ${input.classLevel} referral. Administrative follow-up with ${safeName} is requested to reinforce expectations and accountability.`,
  ];

  // Parent/Guardian Email (strictly generic Parent/Guardian salutation + gender-neutral pronouns)
  const emailSubject = `${safeName} — ${titleContext} Update (${ord} Occurrence · ${safeSection})`;

  const emailInterventions = selectedResponses.map((r) => r.emailPhrase);
  const customClean = (input.customIntervention || '').trim();

  const interventionsParts: string[] = [];
  if (emailInterventions.length > 0) {
    interventionsParts.push(
      `In the classroom, I have already ${joinListNatural(emailInterventions)}.`
    );
  } else if (!customClean) {
    interventionsParts.push(
      `In the classroom, I have addressed this directly with ${firstName} and reviewed our expectations with them.`
    );
  }
  if (customClean) {
    const formattedCustom =
      customClean.charAt(0).toUpperCase() + customClean.slice(1).replace(/\.$/, '');
    interventionsParts.push(`Additional classroom support implemented: ${formattedCustom}.`);
  }
  const interventionsParagraph = interventionsParts.join(' ');

  const partnershipAsks: string[] = [];
  if (hasTardy) {
    partnershipAsks.push('arriving to class before the bell');
  }
  if (hasCutting) {
    partnershipAsks.push('reporting directly to every scheduled class period');
  }
  if (hasBathroom) {
    partnershipAsks.push(
      'using the restroom during passing periods when possible (or letting us know if there is a medical need for a nurse pass)'
    );
  }

  const emailBodyLines: string[] = [
    'Dear Parent/Guardian,',
    '',
    `I am reaching out to share an update regarding ${safeName} in ${safeSection}. This marks their ${ord} documented occurrence involving ${joinListNatural(contextLabels).toLowerCase()}.`,
    '',
    ...emailDetailParagraphs,
    '',
    interventionsParagraph,
    '',
    `I would appreciate your partnership in speaking with ${firstName} at home about ${joinListNatural(
      partnershipAsks
    )}. Please feel free to reply to this email if there are any questions, health updates, or barriers affecting them so we can work together to support their success.`,
    '',
    'Thank you for your time and partnership,',
    teacherSign,
  ];

  // Parent/Guardian Text Message (concise SMS format, generic Parent/Guardian greeting, gender-neutral pronouns)
  const smsClauses: string[] = [];
  if (hasTardy) {
    smsClauses.push(minsLate ? `arrived ~${minsLate} min late` : 'arrived tardy');
  }
  if (hasCutting) {
    smsClauses.push('did not report to class (unexcused)');
  }
  if (hasBathroom) {
    const stats = input.passStats;
    if (input.includePassStats && stats) {
      smsClauses.push(
        `requested frequent restroom passes (${stats.passesUsed} of ${stats.maxPasses} quarter passes used)`
      );
    } else {
      smsClauses.push('requested frequent/extended restroom passes');
    }
  }

  const smsHomeAsks: string[] = [];
  if (hasTardy) smsHomeAsks.push('arriving before the bell');
  if (hasCutting) smsHomeAsks.push('attending every scheduled class');
  if (hasBathroom) {
    smsHomeAsks.push('using passing periods when possible or sharing any health needs');
  }

  const textMessage = [
    `Hello Parent/Guardian, this is ${teacherSign} from ${safeSection}.`,
    `On ${readableDate}, ${safeName} ${joinListNatural(smsClauses)}, marking their ${ord} occurrence.`,
    `I checked in with ${firstName} in class about expectations—please reinforce ${joinListNatural(
      smsHomeAsks
    )} at home.`,
    'Please reply if there are any questions or updates we should know.',
  ].join(' ');

  return {
    referralTitle,
    referralBody: referralBodyLines.join('\n'),
    emailSubject,
    emailBody: emailBodyLines.join('\n'),
    textMessage,
  };
}
