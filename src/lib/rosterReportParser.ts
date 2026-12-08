import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { LIMITS, type GuardianContact, type StudentDoc } from '../types/classroom';

// Configure pdf.js worker locally for client-side parsing (no PII leaves browser)
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ParsedReportStudent {
  sourceIndex: number;
  rawStudentHeader: string;
  gradeLevel: string;
  firstName: string;
  lastName: string;
  displayName: string; // e.g. "A'Lontae Austin"
  stateId: string;     // e.g. "VP3177409"
  gender: string;      // e.g. "F", "M", "O"
  pronouns: string;    // e.g. "He/Him", "She/Her", "They/Them"
  guardians: GuardianContact[];
}

export interface StudentMatchResult {
  parsed: ParsedReportStudent;
  matchedStudentId: string | null;
  confidence: 'exact' | 'normalized' | 'fuzzy' | 'unmatched';
  include: boolean;
}

interface TextItemPos {
  str: string;
  x: number;
  y: number;
  width: number;
}

interface YBandLine {
  y: number;
  items: TextItemPos[];
  text: string;
}

const PRONOUN_PAREN_RE = /\(([^)]*(?:\/|he|she|they|ze|xe|any|pronoun)[^)]*)\)/i;
const DATE_RE = /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const STATE_ID_RE = /#([A-Za-z0-9-]{4,32})\b/;
const PHONE_LINE_RE =
  /^(?:(C|Cell|H|Home|Wk|Work|Oth|Other|M|Mobile|P|Phone|F|Fax)\s*:\s*)?(?:\+?1[\s.\-\u2010-\u2015\u2212]?)?(?:\(\d{3}\)|\d{3})[\s.\-\u2010-\u2015\u2212]?\d{3}[\s.\-\u2010-\u2015\u2212]?\d{4}(?:\s*(?:x|ext\.?)\s*\d+)?$/i;
const LABELED_PHONE_TEST_RE =
  /(?:C|Cell|H|Home|Wk|Work|Oth|Other|M|Mobile|P|Phone)\s*:\s*(?:\+?1[\s.\-\u2010-\u2015\u2212]?)?(?:\(\d{3}\)|\d{3})[\s.\-\u2010-\u2015\u2212]?\d{3}[\s.\-\u2010-\u2015\u2212]?\d{4}/i;
const LABELED_PHONE_ONLY_RE =
  /(?:C|Cell|H|Home|Wk|Work|Oth|Other|M|Mobile|P|Phone)\s*:\s*(?:\+?1[\s.\-\u2010-\u2015\u2212]?)?(?:\(\d{3}\)|\d{3})[\s.\-\u2010-\u2015\u2212]?\d{3}[\s.\-\u2010-\u2015\u2212]?\d{4}(?:\s*(?:x|ext\.?)\s*\d+)?/gi;
const LABELED_PHONE_TOKEN_RE =
  /(?:(?:C|Cell|H|Home|Wk|Work|Oth|Other|M|Mobile|P|Phone)\s*:\s*)?(?:\+?1[\s.\-\u2010-\u2015\u2212]?)?(?:\(\d{3}\)|\d{3})[\s.\-\u2010-\u2015\u2212]?\d{3}[\s.\-\u2010-\u2015\u2212]?\d{4}/gi;
const BARE_LEADING_PHONE_RE =
  /^((?:\+?1[\s.\-\u2010-\u2015\u2212]?)?(?:\(\d{3}\)|\d{3})[\s.\-\u2010-\u2015\u2212]?\d{3}[\s.\-\u2010-\u2015\u2212]?\d{4})(?:\s+(.*))?$/;
const SUFFIX_RE = /\b(jr|sr|ii|iii|iv|v)\.?$/i;

function isAddressOrNoiseLine(raw: string): boolean {
  const s = raw.replace(/\s+/g, ' ').trim();
  if (!s) return true;
  if (/^[,;|.\-–—/\\]+$/.test(s)) return true;
  if (/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(s)) return true;
  if (/^#[A-Za-z0-9-]+$/.test(s)) return true;
  // Pure 5- or 9-digit ZIP code
  if (/^\d{5}(?:-\d{4})?$/.test(s)) return true;
  // Street address starting with house/building number (e.g. "4003 Rosemond Rd")
  if (/^\d{1,6}\s+[A-Za-z0-9]/.test(s)) return true;
  // P.O. Box
  if (/^p\.?\s*o\.?\s*box\b/i.test(s)) return true;
  // Unit / Apt lines
  if (/^(?:apt|apartment|unit|ste|suite|lot|bldg)\s*[#:]?\s*[A-Za-z0-9-]+$/i.test(s)) return true;
  // City with trailing comma (e.g. "Cleveland Heights,")
  if (/^[A-Za-z][A-Za-z\s.'-]{1,45},\s*$/.test(s)) return true;
  // State + ZIP (e.g. "OH 44121", "Oh 44121", "Ohio 44118-1234")
  if (/^[A-Za-z]{2,15}\s+\d{5}(?:-\d{4})?$/.test(s)) return true;
  // City, State ZIP (e.g. "Cleveland Heights, OH 44121")
  if (/^[A-Za-z\s.'-]+,?\s+[A-Za-z]{2}\s+\d{5}(?:-\d{4})?$/.test(s)) return true;
  // Explicit street address suffix with no @
  if (
    !EMAIL_RE.test(s) &&
    /\d/.test(s) &&
    /\b(?:rd|road|st|street|ave|avenue|blvd|boulevard|dr|drive|ln|lane|ct|court|cir|circle|way|pl|place|pkwy|parkway|ter|terrace|trl|trail|hwy|highway)\b\.?/i.test(
      s
    )
  ) {
    return true;
  }
  return false;
}

function titleCaseWord(word: string): string {
  if (!word) return '';
  // Fix ALL CAPS words (including apostrophes/hyphens like A'LONTAE -> A'Lontae)
  const isAllUpper = word === word.toUpperCase() && /[A-Z]/.test(word);
  if (!isAllUpper) return word;
  return word
    .toLowerCase()
    .replace(/(^|['-])([a-z])/g, (_, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
}

function smartTitleCaseName(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => {
      if (/^(jr|sr)\.?$/i.test(w)) {
        return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
      }
      if (/^(ii|iii|iv|v)$/i.test(w)) {
        return w.toUpperCase();
      }
      return titleCaseWord(w);
    })
    .join(' ');
}

function stripMiddleInitial(firstPart: string): string {
  const tokens = firstPart.trim().split(/\s+/).filter(Boolean);
  if (tokens.length >= 2) {
    const lastToken = tokens[tokens.length - 1];
    if (/^[A-Za-z]\.?$/.test(lastToken)) {
      tokens.pop();
    }
  }
  return tokens.join(' ');
}

function stripSuffixForMatch(lastPart: string): string {
  return lastPart.replace(SUFFIX_RE, '').replace(/,\s*$/, '').trim();
}

export function normalizeNameToken(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019'`]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseStudentNameHeader(rawHeader: string): {
  gradeLevel: string;
  firstName: string;
  lastName: string;
  displayName: string;
  pronouns: string;
  trailingGender: string;
} | null {
  let working = rawHeader.replace(/\s+/g, ' ').trim();
  if (!working) return null;

  let pronouns = '';
  const pronounMatch = PRONOUN_PAREN_RE.exec(working);
  if (pronounMatch) {
    pronouns = pronounMatch[1].trim().slice(0, LIMITS.PRONOUNS_MAX);
    working = (working.slice(0, pronounMatch.index) + ' ' + working.slice(pronounMatch.index + pronounMatch[0].length))
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Strip dates like 11/02/2026
  working = working.replace(DATE_RE, ' ').replace(/\s+/g, ' ').trim();

  // Extract leading grade level e.g. "09 "
  let gradeLevel = '';
  const gradeMatch = /^(\d{1,2})\s+(.+)$/.exec(working);
  if (gradeMatch) {
    gradeLevel = gradeMatch[1];
    working = gradeMatch[2].trim();
  }

  // Must contain a comma in "Last, First [Middle]" format
  const commaIdx = working.indexOf(',');
  if (commaIdx <= 0) return null;

  const rawLast = working.slice(0, commaIdx).trim();
  let rawFirstSide = working.slice(commaIdx + 1).trim();
  if (!rawLast || !rawFirstSide) return null;

  // In text-paste mode, gender token (M/F/O/NB/X) may appear at the end of rawFirstSide
  let trailingGender = '';
  const trailingGenderMatch = /\s+(M|F|O|X|NB|Male|Female|Nonbinary)$/i.exec(rawFirstSide);
  if (trailingGenderMatch) {
    trailingGender = trailingGenderMatch[1].toUpperCase();
    rawFirstSide = rawFirstSide.slice(0, trailingGenderMatch.index).trim();
  }

  const cleanedFirstRaw = stripMiddleInitial(rawFirstSide);
  const firstName = smartTitleCaseName(cleanedFirstRaw || rawFirstSide);
  const lastNameNoSuffix = stripSuffixForMatch(rawLast);
  const lastName = smartTitleCaseName(lastNameNoSuffix || rawLast);
  const displayName = `${firstName} ${lastName}`.trim().slice(0, LIMITS.STUDENT_NAME_MAX);

  if (!firstName || !lastName) return null;

  return {
    gradeLevel,
    firstName,
    lastName,
    displayName,
    pronouns,
    trailingGender,
  };
}

function formatPhoneToken(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  return trimmed.replace(/^([A-Za-z]+)\s*:\s*/, (_, label: string) => `${label}: `);
}

function parseGuardianLines(lines: string[]): GuardianContact[] {
  const guardians: GuardianContact[] = [];
  let current: { name: string; email: string; phones: string[] } | null = null;

  const flushCurrent = () => {
    if (!current) return;
    const cleanedName = current.name.trim();
    if (!cleanedName && !current.email && current.phones.length === 0) {
      current = null;
      return;
    }
    const phoneStr = Array.from(new Set(current.phones))
      .join(' · ')
      .slice(0, LIMITS.GUARDIAN_PHONE_MAX);
    const contact: GuardianContact = {
      name: smartTitleCaseName(cleanedName || 'Parent/Guardian').slice(0, LIMITS.GUARDIAN_NAME_MAX),
    };
    if (current.email) {
      contact.email = current.email.slice(0, LIMITS.EMAIL_MAX);
    }
    if (phoneStr) {
      contact.phone = phoneStr;
    }
    guardians.push(contact);
    current = null;
  };

  const ensureCurrent = () => {
    if (!current) {
      current = { name: '', email: '', phones: [] };
    }
    return current;
  };

  for (const rawLine of lines) {
    let line = rawLine.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    // Skip boilerplate headers if any leaked into block
    if (
      /^(guardian(?:\(s\)|s)?|student|gender|start date|end date|grade levels:|active students:|address|home phone|phone|contact)$/i.test(
        line
      )
    ) {
      continue;
    }

    // 1. Extract any email anywhere on the line (even if preceded by street address from adjacent column)
    const emailMatch = EMAIL_RE.exec(line);
    if (emailMatch) {
      const foundEmail = emailMatch[0].trim();
      const target = ensureCurrent();
      if (target.email && target.email.toLowerCase() !== foundEmail.toLowerCase() && target.name) {
        flushCurrent();
        current = { name: '', email: foundEmail, phones: [] };
      } else if (!target.email) {
        target.email = foundEmail;
      }

      const remainder = (
        line.slice(0, emailMatch.index) +
        ' ' +
        line.slice(emailMatch.index + emailMatch[0].length)
      )
        .replace(/\s+/g, ' ')
        .trim();

      if (!remainder || remainder.length < 3 || isAddressOrNoiseLine(remainder)) {
        continue;
      }
      line = remainder;
    }

    // 2. Extract any labeled phone(s) (e.g. "C:(216)319-7631", even if city like "Cleveland Heights," sits to its left)
    const labeledPhones = line.match(LABELED_PHONE_ONLY_RE);
    if (labeledPhones && labeledPhones.length > 0) {
      const target = ensureCurrent();
      labeledPhones.forEach((pt) => target.phones.push(formatPhoneToken(pt)));

      const remainder = line
        .replace(LABELED_PHONE_ONLY_RE, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (!remainder || isAddressOrNoiseLine(remainder)) {
        continue;
      }
      line = remainder;
    }

    // 3. Pure phone line (with or without labels)
    const cleanPhoneTest = line.replace(/\s*·\s*/g, ' ').trim();
    if (PHONE_LINE_RE.test(cleanPhoneTest)) {
      // Only attach an unlabeled standalone phone if we already have an active guardian name;
      // otherwise it may be a household phone line above the first guardian block — wait, attach if current exists
      if (current) {
        current.phones.push(formatPhoneToken(cleanPhoneTest));
      }
      continue;
    }

    const phoneTokens = line.match(LABELED_PHONE_TOKEN_RE);
    if (
      phoneTokens &&
      line.replace(LABELED_PHONE_TOKEN_RE, '').replace(/[,;|\s]/g, '').length === 0
    ) {
      const target = ensureCurrent();
      phoneTokens.forEach((pt) => target.phones.push(formatPhoneToken(pt)));
      continue;
    }

    // 4. Strip a leading unlabeled phone if an adjacent Home Phone column leaked in front of a guardian name
    // (e.g. "(216)394-7120 Shaki Johnson" -> "Shaki Johnson")
    const leadingPhoneMatch = BARE_LEADING_PHONE_RE.exec(line);
    if (leadingPhoneMatch) {
      const afterPhone = (leadingPhoneMatch[2] || '').trim();
      if (!afterPhone || isAddressOrNoiseLine(afterPhone)) {
        continue;
      }
      line = afterPhone;
    }

    // 5. Ignore street addresses, cities, state+ZIP, pure dates, or #StateIds
    if (isAddressOrNoiseLine(line)) {
      continue;
    }

    // 6. Valid Guardian Name line
    if (current && current.name) {
      flushCurrent();
    }
    if (current && !current.name) {
      current.name = line;
    } else {
      current = {
        name: line,
        email: '',
        phones: [],
      };
    }
  }

  flushCurrent();
  return guardians.slice(0, LIMITS.MAX_GUARDIANS);
}

function groupItemsByY(items: TextItemPos[], tolerance: number = 3.0): YBandLine[] {
  if (items.length === 0) return [];
  const sorted = [...items].sort((a, b) => {
    if (Math.abs(b.y - a.y) > tolerance) return b.y - a.y;
    return a.x - b.x;
  });

  const bands: YBandLine[] = [];
  for (const item of sorted) {
    const lastBand = bands[bands.length - 1];
    if (lastBand && Math.abs(lastBand.y - item.y) <= tolerance) {
      lastBand.items.push(item);
    } else {
      bands.push({ y: item.y, items: [item], text: '' });
    }
  }

  return bands.map((band) => {
    band.items.sort((a, b) => a.x - b.x);
    band.text = band.items.map((it) => it.str).join(' ').replace(/\s+/g, ' ').trim();
    return band;
  });
}

interface HorizontalCell {
  x: number;
  text: string;
}

/**
 * Splits a Y-band line into separate column cells wherever there is a wide horizontal gap (> 12pt)
 * so adjacent columns (like Home Phone / Address on the left and Guardian(s) on the right)
 * never get concatenated into a single string.
 */
function splitLineIntoHorizontalCells(items: TextItemPos[], gapThreshold: number = 12): HorizontalCell[] {
  if (items.length === 0) return [];
  const sorted = [...items].sort((a, b) => a.x - b.x);
  const groups: TextItemPos[][] = [[sorted[0]]];

  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    const prevRight = prev.x + Math.max(0, prev.width);
    const gap = curr.x - prevRight;
    if (gap > gapThreshold) {
      groups.push([curr]);
    } else {
      groups[groups.length - 1].push(curr);
    }
  }

  return groups.map((grp) => ({
    x: grp[0].x,
    text: grp.map((it) => it.str).join(' ').replace(/\s+/g, ' ').trim(),
  }));
}

function isStudentHeaderCandidate(text: string): boolean {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return false;
  if (/^(course:|room:|term\(s\):|active students:|grade levels:|effective date:|generated on|page \d+|section rosters|teacher:|courses:|\d{2}-\d{2}\s)/i.test(cleaned)) {
    return false;
  }
  // Typically "09 Last, First [M]" or "Last, First [M]"
  if (/^\d{1,2}\s+[^,]{2,},\s+[^,]{2,}/.test(cleaned)) return true;
  if (/^[A-Za-z'`.\- ]{2,},\s+[A-Za-z'`.\- ]{2,}/.test(cleaned) && !EMAIL_RE.test(cleaned)) {
    return true;
  }
  return false;
}

function cleanGenderCode(raw: string): string {
  const trimmed = raw.replace(DATE_RE, '').replace(/\s+/g, ' ').trim();
  if (!trimmed) return '';
  if (/^(M|F|O|X|NB|Male|Female|Nonbinary)$/i.test(trimmed)) {
    return trimmed.length <= 2 ? trimmed.toUpperCase() : trimmed;
  }
  const firstToken = trimmed.split(' ')[0];
  if (/^(M|F|O|X|NB)$/i.test(firstToken)) {
    return firstToken.toUpperCase();
  }
  return trimmed.slice(0, LIMITS.GENDER_MAX);
}

/**
 * Extracts and parses student & guardian records locally from an Infinite Campus
 * "Section Rosters" PDF (or similar roster table PDF) using pdfjs-dist coordinates.
 */
export async function parseRosterReportPdf(file: File): Promise<ParsedReportStudent[]> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;

  const parsedStudents: ParsedReportStudent[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();

    const rawItems: TextItemPos[] = [];
    for (const item of content.items) {
      if (!('str' in item) || typeof item.str !== 'string') continue;
      const text = item.str.trim();
      if (!text) continue;
      const transform = item.transform as number[];
      rawItems.push({
        str: text,
        x: transform[4] ?? 0,
        y: transform[5] ?? 0,
        width: 'width' in item && typeof item.width === 'number' ? item.width : 0,
      });
    }

    if (rawItems.length === 0) continue;

    // Detect table column header row ("Student ... Gender ... Guardian(s)")
    const allLines = groupItemsByY(rawItems, 3.0);
    let headerY = Infinity;
    let studentColMaxX = 185;
    let genderColMinX = 185;
    let genderColMaxX = 240;
    let guardianColMinX = 300;
    let detectedGuardianHeader = false;

    for (const line of allLines) {
      const hasStudentHdr = line.items.some((it) => /^student(?:\s+name)?$/i.test(it.str.trim()));
      const genderItem = line.items.find((it) => /^gender$/i.test(it.str.trim()));
      const guardianItem = line.items.find((it) =>
        /^guardian(?:\(s\)|s)?$/i.test(it.str.trim())
      );
      const guardianWordItem =
        guardianItem ||
        line.items.find((it) => /\bguardian(?:\(s\)|s)?\b/i.test(it.str.trim()));
      const startDateItem = line.items.find((it) => /^start\s*date$/i.test(it.str.trim()));
      const addressOrPhoneItem = line.items.find((it) =>
        /^(?:home\s+)?(?:address|phone)/i.test(it.str.trim())
      );

      if ((hasStudentHdr && genderItem) || (genderItem && guardianWordItem) || (hasStudentHdr && guardianWordItem)) {
        headerY = line.y;
        if (genderItem) {
          genderColMinX = genderItem.x - 20;
          studentColMaxX = genderColMinX;
        } else if (guardianWordItem) {
          studentColMaxX = guardianWordItem.x - 20;
        }

        if (guardianItem) {
          guardianColMinX = guardianItem.x - 16;
          detectedGuardianHeader = true;
        } else if (guardianWordItem) {
          // If combined inside a single text item like "Address   Guardian(s)", estimate start of "Guardian"
          const match = /\bguardian/i.exec(guardianWordItem.str);
          const ratio =
            match && guardianWordItem.str.length > 0
              ? match.index / guardianWordItem.str.length
              : 0;
          guardianColMinX =
            guardianWordItem.x + ratio * Math.max(0, guardianWordItem.width) - 12;
          detectedGuardianHeader = true;
        }

        if (startDateItem) {
          genderColMaxX = startDateItem.x - 10;
        } else if (addressOrPhoneItem) {
          genderColMaxX = Math.min(guardianColMinX, addressOrPhoneItem.x - 10);
        } else if (guardianWordItem) {
          genderColMaxX = Math.min(guardianColMinX, (genderItem?.x ?? 185) + 55);
        } else {
          genderColMaxX = (genderItem?.x ?? 185) + 55;
        }
        break;
      }
    }

    // Filter items strictly below the table header
    const bodyItems = rawItems.filter((it) => it.y < headerY - 3);
    if (bodyItems.length === 0) continue;

    // Infer the X-start of the Guardian(s) sub-column from all right-side cells across this page,
    // so if an adjacent Home Phone / Address column fell inside rightItems, we isolate ONLY the Guardian column.
    const candidateRightItems = bodyItems.filter((it) => it.x >= guardianColMinX);
    const rightYBands = groupItemsByY(candidateRightItems, 3.0);
    const guardianEvidenceXs: number[] = [];
    for (const band of rightYBands) {
      const cells = splitLineIntoHorizontalCells(band.items, 12);
      for (const cell of cells) {
        if (EMAIL_RE.test(cell.text) || LABELED_PHONE_TEST_RE.test(cell.text)) {
          guardianEvidenceXs.push(cell.x);
        }
      }
    }
    if (guardianEvidenceXs.length > 0) {
      const minEvidenceX = Math.min(...guardianEvidenceXs);
      if (!detectedGuardianHeader || minEvidenceX - guardianColMinX > 25) {
        guardianColMinX = minEvidenceX - 16;
      }
    }

    const studentColItems = bodyItems.filter((it) => it.x < studentColMaxX);
    const studentColLines = groupItemsByY(studentColItems, 3.0);

    // Identify start of each student block in the left column
    interface RowAnchor {
      y: number;
      headerText: string;
      parsedHeader: NonNullable<ReturnType<typeof parseStudentNameHeader>>;
    }
    const anchors: RowAnchor[] = [];
    for (const line of studentColLines) {
      if (!isStudentHeaderCandidate(line.text)) continue;
      const parsedHeader = parseStudentNameHeader(line.text);
      if (!parsedHeader) continue;
      anchors.push({
        y: line.y,
        headerText: line.text,
        parsedHeader,
      });
    }

    // Fallback if Student column header wasn't detected cleanly and studentColMaxX was too narrow
    if (anchors.length === 0) {
      const pageTextFallback = allLines.map((l) => l.text).join('\n');
      const fallbackParsed = parseRosterReportText(pageTextFallback);
      fallbackParsed.forEach((entry) => {
        parsedStudents.push({
          ...entry,
          sourceIndex: parsedStudents.length,
        });
      });
      continue;
    }

    // Slice page body items into vertical bands between consecutive student anchors
    for (let i = 0; i < anchors.length; i++) {
      const current = anchors[i];
      const next = anchors[i + 1];
      const topY = current.y + 4.5;
      const bottomY = next ? next.y + 4.5 : -Infinity;

      const rowItems = bodyItems.filter((it) => it.y <= topY && it.y > bottomY);

      const leftItems = rowItems.filter((it) => it.x < studentColMaxX);
      const genderItems = rowItems.filter(
        (it) => it.x >= genderColMinX && it.x < genderColMaxX
      );
      const rightItems = rowItems.filter((it) => it.x >= guardianColMinX);

      // Extract State ID (#VP3177409) from student column lines
      let stateId = '';
      const leftLines = groupItemsByY(leftItems, 3.0);
      for (const l of leftLines) {
        const sidMatch = STATE_ID_RE.exec(l.text);
        if (sidMatch) {
          stateId = sidMatch[1].trim().slice(0, LIMITS.STATE_ID_MAX);
          break;
        }
      }

      // Extract Gender from middle column
      const genderText = genderItems
        .sort((a, b) => a.x - b.x)
        .map((it) => it.str)
        .join(' ');
      const gender = cleanGenderCode(genderText || current.parsedHeader.trailingGender);

      // Split each Y-line in the right column by horizontal gaps (>12pt) so adjacent columns never merge
      const rightBands = groupItemsByY(rightItems, 3.0);
      const rightLines: string[] = [];
      for (const band of rightBands) {
        const cells = splitLineIntoHorizontalCells(band.items, 12);
        if (cells.length <= 1) {
          if (cells[0]?.text) rightLines.push(cells[0].text);
        } else {
          // If multiple cells share a Y line, keep only the cell(s) belonging to the Guardian column
          // (skipping any Address/Home Phone cell on the left).
          const nonAddressCells = cells.filter(
            (c, idx) =>
              !isAddressOrNoiseLine(c.text) &&
              !(
                idx === 0 &&
                PHONE_LINE_RE.test(c.text) &&
                !LABELED_PHONE_TEST_RE.test(c.text)
              )
          );
          const chosen = nonAddressCells.length > 0 ? nonAddressCells : cells.slice(-1);
          chosen.forEach((c) => {
            if (c.text) rightLines.push(c.text);
          });
        }
      }
      const guardians = parseGuardianLines(rightLines);

      parsedStudents.push({
        sourceIndex: parsedStudents.length,
        rawStudentHeader: current.headerText,
        gradeLevel: current.parsedHeader.gradeLevel,
        firstName: current.parsedHeader.firstName,
        lastName: current.parsedHeader.lastName,
        displayName: current.parsedHeader.displayName,
        stateId,
        gender,
        pronouns: current.parsedHeader.pronouns,
        guardians,
      });
    }
  }

  return parsedStudents;
}

/**
 * Fallback raw-text parser for pasted Section Rosters report text.
 */
export function parseRosterReportText(rawText: string): ParsedReportStudent[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const results: ParsedReportStudent[] = [];
  let active: {
    headerText: string;
    parsedHeader: NonNullable<ReturnType<typeof parseStudentNameHeader>>;
    stateId: string;
    gender: string;
    guardianLines: string[];
  } | null = null;

  const flush = () => {
    if (!active) return;
    results.push({
      sourceIndex: results.length,
      rawStudentHeader: active.headerText,
      gradeLevel: active.parsedHeader.gradeLevel,
      firstName: active.parsedHeader.firstName,
      lastName: active.parsedHeader.lastName,
      displayName: active.parsedHeader.displayName,
      stateId: active.stateId,
      gender: cleanGenderCode(active.gender || active.parsedHeader.trailingGender),
      pronouns: active.parsedHeader.pronouns,
      guardians: parseGuardianLines(active.guardianLines),
    });
    active = null;
  };

  for (const line of lines) {
    if (
      /^(26-27|effective date:|generated on|page \d+ of \d+|section rosters|teacher:|courses:|course:|room:|term\(s\):|active students:|student gender)/i.test(
        line
      )
    ) {
      continue;
    }

    if (isStudentHeaderCandidate(line)) {
      const parsedHeader = parseStudentNameHeader(line);
      if (parsedHeader) {
        flush();
        active = {
          headerText: line,
          parsedHeader,
          stateId: '',
          gender: parsedHeader.trailingGender,
          guardianLines: [],
        };
        continue;
      }
    }

    if (!active) continue;

    const sidMatch = STATE_ID_RE.exec(line);
    if (sidMatch && !active.stateId) {
      active.stateId = sidMatch[1].trim().slice(0, LIMITS.STATE_ID_MAX);
      const remainder = line.replace(sidMatch[0], '').trim();
      if (remainder) {
        active.guardianLines.push(remainder);
      }
      continue;
    }

    if (!active.gender && /^(M|F|O|X|NB)$/i.test(line)) {
      active.gender = line.toUpperCase();
      continue;
    }

    active.guardianLines.push(line);
  }

  flush();
  return results;
}

function splitRosterStudentName(fullName: string): { first: string; last: string; fullNorm: string } {
  const norm = normalizeNameToken(fullName);
  const parts = norm.split(' ').filter(Boolean);
  if (parts.length === 0) return { first: '', last: '', fullNorm: '' };
  if (parts.length === 1) return { first: parts[0], last: '', fullNorm: norm };
  // Strip trailing suffix if present
  const lastRaw = parts[parts.length - 1];
  const filteredParts =
    parts.length > 2 && /^(jr|sr|ii|iii|iv|v)$/.test(lastRaw)
      ? parts.slice(0, -1)
      : parts;
  return {
    first: filteredParts[0],
    last: filteredParts.slice(1).join(' '),
    fullNorm: filteredParts.join(' '),
  };
}

export function matchParsedStudentsToRoster(
  parsedList: ParsedReportStudent[],
  rosterStudents: StudentDoc[]
): StudentMatchResult[] {
  const indexedRoster = rosterStudents.map((st) => ({
    student: st,
    ...splitRosterStudentName(st.name),
  }));

  const usedStudentIds = new Set<string>();

  return parsedList.map((parsed) => {
    const pFirst = normalizeNameToken(parsed.firstName);
    const pLast = normalizeNameToken(parsed.lastName);
    const pFull = `${pFirst} ${pLast}`.trim();

    // 1. Exact first + last normalized match
    let exactMatch = indexedRoster.find(
      (r) =>
        !usedStudentIds.has(r.student.id) &&
        ((r.fullNorm === pFull && pFull.length > 0) ||
          (r.first === pFirst && r.last === pLast && pFirst.length > 0 && pLast.length > 0))
    );

    if (exactMatch) {
      usedStudentIds.add(exactMatch.student.id);
      const isLiteralExact =
        exactMatch.student.name.trim().toLowerCase() === parsed.displayName.trim().toLowerCase();
      return {
        parsed,
        matchedStudentId: exactMatch.student.id,
        confidence: isLiteralExact ? 'exact' : 'normalized',
        include: true,
      };
    }

    // 2. Same State ID match if student already has stateId/badgeCode synced
    if (parsed.stateId) {
      const sidLower = parsed.stateId.toLowerCase();
      const idMatch = indexedRoster.find(
        (r) =>
          !usedStudentIds.has(r.student.id) &&
          (r.student.stateId?.toLowerCase() === sidLower ||
            r.student.badgeCode?.toLowerCase() === sidLower)
      );
      if (idMatch) {
        usedStudentIds.add(idMatch.student.id);
        return {
          parsed,
          matchedStudentId: idMatch.student.id,
          confidence: 'normalized',
          include: true,
        };
      }
    }

    // 3. Fuzzy match: same last name (or primary last word) + first name prefix (>= 3 chars)
    const pLastPrimary = pLast.split(' ')[0];
    exactMatch = indexedRoster.find((r) => {
      if (usedStudentIds.has(r.student.id)) return false;
      const rLastPrimary = r.last.split(' ')[0];
      const sameLast =
        (r.last && pLast && r.last === pLast) ||
        (rLastPrimary && pLastPrimary && rLastPrimary === pLastPrimary);
      if (!sameLast) return false;
      const minLen = Math.min(r.first.length, pFirst.length);
      if (minLen >= 3 && (r.first.startsWith(pFirst) || pFirst.startsWith(r.first))) {
        return true;
      }
      // Or swapped "Last First" on roster
      return r.first === pLast && r.last === pFirst;
    });

    if (exactMatch) {
      usedStudentIds.add(exactMatch.student.id);
      return {
        parsed,
        matchedStudentId: exactMatch.student.id,
        confidence: 'fuzzy',
        include: true,
      };
    }

    return {
      parsed,
      matchedStudentId: null,
      confidence: 'unmatched',
      include: false,
    };
  });
}
