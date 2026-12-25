import {
  PRIVACY_EXPORT_SECTIONS,
  PrivacyExportSectionSchema,
  type PrivacyExportCounts,
  type PrivacyExportSection,
} from '@shakti/contracts';
import { z } from 'zod';
import { zipArchive } from '../files/zip';
import { redactText } from '../ports/redaction';
import { maskTypedIdentity } from './input-masking';

/**
 * DP1: the export of a person's records for their access request (docs/runs/phase7/
 * dp1-privacy-rights.md, point 2). The worker reads the records through
 * `app.privacy_export_records()` and this module writes them: one CSV file per part, holding only
 * the columns listed here, each value masked as the screens mask it, with a short note on what the
 * archive holds. A column the database answers but this list does not name is never written, so
 * a cost, a margin or a supplier's rate cannot reach the file even if the query is widened.
 *
 * How each column is written:
 * - `name`: kept as written, but an Aadhaar number in it keeps only its last four digits;
 * - `text` (notes, addresses, messages): as the logs keep free text (`redactText()`): an Aadhaar
 *   number hidden whole, a phone number kept only by its last four digits, email and UPI
 *   addresses replaced;
 * - `phone` and `identity` (a GSTIN): only the last four characters, the rest starred;
 * - `email`: the person's own address, as the customer's page shows it;
 * - `code`: a stored code in words (`in_progress` as "In progress");
 * - `time` and `date`: DD-MM-YYYY (with HH:mm for a time) in India's time;
 * - `number`, `money` and `yesNo`: as numbers, rupee amounts with two decimals, and yes or no.
 */
export type ExportColumnKind =
  | 'name'
  | 'text'
  | 'phone'
  | 'identity'
  | 'email'
  | 'code'
  | 'time'
  | 'date'
  | 'number'
  | 'money'
  | 'yesNo';

/** The columns of each part, in the order they are written. */
export const PRIVACY_EXPORT_COLUMNS: Readonly<
  Record<PrivacyExportSection, readonly (readonly [string, ExportColumnKind])[]>
> = {
  people: [
    ['name', 'name'],
    ['email', 'email'],
    ['language', 'code'],
    ['addedAt', 'time'],
  ],
  phones: [
    ['person', 'name'],
    ['phone', 'phone'],
    ['primary', 'yesNo'],
    ['whatsapp', 'yesNo'],
    ['dnd', 'yesNo'],
  ],
  customers: [
    ['name', 'name'],
    ['type', 'code'],
    ['gstin', 'identity'],
    ['addedAt', 'time'],
  ],
  sites: [
    ['type', 'code'],
    ['address', 'text'],
    ['village', 'text'],
    ['tehsil', 'text'],
    ['district', 'text'],
    ['stateCode', 'name'],
    ['pin', 'name'],
    ['latitude', 'number'],
    ['longitude', 'number'],
  ],
  consents: [
    ['person', 'name'],
    ['channel', 'code'],
    ['purpose', 'code'],
    ['source', 'code'],
    ['textVersion', 'name'],
    ['givenAt', 'time'],
    ['withdrawnAt', 'time'],
  ],
  leads: [
    ['stage', 'name'],
    ['state', 'code'],
    ['source', 'name'],
    ['createdAt', 'time'],
    ['qualifiedAt', 'time'],
    ['anonymisedAt', 'time'],
  ],
  qualifications: [
    ['pumpDepthFt', 'number'],
    ['requiredHp', 'number'],
    ['monthlyBill', 'money'],
    ['roofAreaSqFt', 'number'],
    ['sanctionedLoadKw', 'number'],
    ['consumerNo', 'identity'],
  ],
  sizings: [
    ['kind', 'code'],
    ['inputs', 'text'],
    ['withinLimits', 'yesNo'],
    ['at', 'time'],
  ],
  timeline: [
    ['type', 'code'],
    ['note', 'text'],
    ['at', 'time'],
  ],
  calls: [
    ['direction', 'code'],
    ['outcome', 'name'],
    ['startedAt', 'time'],
    ['seconds', 'number'],
  ],
  tasks: [
    ['kind', 'code'],
    ['title', 'text'],
    ['dueAt', 'time'],
    ['state', 'code'],
  ],
  quotes: [
    ['number', 'name'],
    ['state', 'code'],
    ['total', 'money'],
    ['createdAt', 'time'],
    ['validUntil', 'time'],
  ],
  orders: [
    ['number', 'name'],
    ['state', 'code'],
    ['total', 'money'],
    ['createdAt', 'time'],
  ],
  payments: [
    ['order', 'name'],
    ['label', 'name'],
    ['amount', 'money'],
    ['paid', 'money'],
    ['state', 'code'],
    ['dueOn', 'date'],
    // DP1b: a payment received (its day and how it came), and a reminder sent.
    ['paidOn', 'date'],
    ['source', 'code'],
    ['remindedOn', 'date'],
  ],
  loans: [
    ['lender', 'name'],
    ['amount', 'money'],
    ['sanctioned', 'money'],
    ['state', 'code'],
    ['createdAt', 'time'],
  ],
  messages: [
    ['direction', 'code'],
    ['kind', 'code'],
    ['text', 'text'],
    ['at', 'time'],
  ],
  // The files the person sent on WhatsApp, each in the archive's folder under the name written.
  media: [
    ['at', 'time'],
    ['file', 'name'],
  ],
  warranty_claims: [
    ['number', 'name'],
    ['state', 'code'],
    ['fault', 'text'],
    ['createdAt', 'time'],
  ],
  serials: [
    ['product', 'name'],
    ['serialNo', 'name'],
    ['deliveredAt', 'time'],
    ['warrantyUntil', 'date'],
  ],
  projects: [
    ['number', 'name'],
    ['state', 'code'],
    ['segment', 'code'],
    ['createdAt', 'time'],
    ['handedOverAt', 'time'],
  ],
  // DP1b (docs/runs/phase7/dp1b-privacy-coverage.md, point 7): the records of the person's
  // projects and orders. Each part's `entry` says which kind of row a line is.
  surveys: [
    ['kind', 'code'],
    ['state', 'code'],
    ['submittedAt', 'time'],
    ['answers', 'text'],
  ],
  site_photos: [
    ['requirement', 'code'],
    ['addedAt', 'time'],
    ['takenAt', 'time'],
    ['latitude', 'number'],
    ['longitude', 'number'],
  ],
  signatures: [
    ['signer', 'name'],
    ['at', 'time'],
  ],
  documents: [
    ['entry', 'code'],
    ['kind', 'code'],
    ['step', 'code'],
    ['state', 'code'],
    ['sent', 'yesNo'],
    // An identity paper's last four characters, as the screens show them; never the whole number.
    ['lastFour', 'name'],
    ['at', 'time'],
  ],
  visits: [
    ['entry', 'code'],
    ['startsAt', 'time'],
    ['endsAt', 'time'],
    ['chosen', 'yesNo'],
    ['state', 'code'],
  ],
  subsidy: [
    ['entry', 'code'],
    ['gate', 'code'],
    ['state', 'code'],
    ['discom', 'name'],
    ['consumerNo', 'identity'],
    ['portalNo', 'identity'],
    ['sanctionedLoadKw', 'number'],
    ['at', 'time'],
    ['decidedAt', 'time'],
  ],
  dispatches: [
    ['number', 'name'],
    ['state', 'code'],
    ['departedAt', 'time'],
    ['deliveredAt', 'time'],
  ],
  // DP1b at J11's merge: the project's handover (the kit by its day, never the PDF) and each
  // maintenance contract term's dates and state.
  handover: [
    ['entry', 'code'],
    ['at', 'time'],
    ['warrantyBasis', 'code'],
    ['kitReadyAt', 'time'],
    ['startsOn', 'date'],
    ['endsOn', 'date'],
    ['termYears', 'number'],
    ['state', 'code'],
  ],
  employee: [
    ['name', 'name'],
    ['phone', 'phone'],
    ['office', 'name'],
    ['joinedOn', 'date'],
    ['leftOn', 'date'],
  ],
  leave: [
    ['type', 'name'],
    ['fromDate', 'date'],
    ['toDate', 'date'],
    ['days', 'number'],
    ['state', 'code'],
    ['note', 'text'],
    ['decisionNote', 'text'],
    ['askedAt', 'time'],
    ['approvedToDate', 'date'],
    ['cancelledAt', 'time'],
    ['cancelReason', 'text'],
  ],
  // DP1b: their own check-ins (the place, never the selfie), corrections, decisions and time away.
  attendance: [
    ['entry', 'code'],
    ['type', 'code'],
    ['at', 'time'],
    ['latitude', 'number'],
    ['longitude', 'number'],
    ['accuracyM', 'number'],
    ['withinSite', 'yesNo'],
    ['onDate', 'date'],
    ['checkIn', 'time'],
    ['checkOut', 'time'],
    ['reason', 'text'],
    ['state', 'code'],
    ['until', 'time'],
  ],
  // Their expense claims and lines, never the receipt or the policy's limit.
  expenses: [
    ['entry', 'code'],
    ['state', 'code'],
    ['total', 'money'],
    ['submittedAt', 'time'],
    ['approvedAt', 'time'],
    ['reimbursedAt', 'time'],
    ['category', 'code'],
    ['spentOn', 'date'],
    ['amount', 'money'],
    ['description', 'text'],
  ],
  incentives: [
    ['month', 'date'],
    ['kind', 'code'],
    ['state', 'code'],
    ['amount', 'money'],
  ],
  // DP1b at HP1's merge: their own words about a help page, and the page.
  feedback: [
    ['screen', 'name'],
    ['words', 'text'],
    ['at', 'time'],
  ],
};

/** What `app.privacy_export_records()` answers: each part's rows, as JSON objects. */
export const PrivacyExportRecordsSchema = z.partialRecord(
  PrivacyExportSectionSchema,
  z.array(z.record(z.string(), z.unknown())),
);
export type PrivacyExportRecords = z.infer<typeof PrivacyExportRecordsSchema> & {
  /** Something that may be the person's was left out, since it may be another's: the note says so. */
  leftOut?: boolean;
  /** Enquiries somebody else made, or somebody nobody can name, are not in it. */
  askedByOthers?: boolean;
  /** They asked on an enquiry in somebody else's name: only what they wrote themselves is in it. */
  askedOnOthers?: boolean;
};

/** The words the archive is written in, from the message catalogue (the web layer gives them). */
export interface PrivacyExportCopy {
  /** The CSV file's name of a part, with its extension. */
  fileName(section: PrivacyExportSection): string;
  /** A column's heading. */
  header(section: PrivacyExportSection, column: string): string;
  yes: string;
  no: string;
  /** The note's file name, and its text, given the rows of each part written. */
  noteName: string;
  note(
    counts: PrivacyExportCounts,
    not: { leftOut: boolean; askedByOthers: boolean; askedOnOthers: boolean },
  ): string;
}

const STAR = '*';

/** Only the last four characters of a value, the rest starred, as the screens show a phone. */
export function lastFourStarred(value: string): string {
  const kept = value.replace(/[^\p{L}\p{Nd}]/gu, '');
  if (kept.length <= 4) return STAR.repeat(kept.length);
  return `${STAR.repeat(kept.length - 4)}${kept.slice(-4)}`;
}

const IST_PARTS = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function istTime(value: string): string {
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return '';
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    IST_PARTS.formatToParts(at).find((p) => p.type === type)?.value ?? '';
  return `${part('day')}-${part('month')}-${part('year')} ${part('hour')}:${part('minute')}`;
}

function calendarDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[3] ?? ''}-${match[2] ?? ''}-${match[1] ?? ''}` : '';
}

/** A stored code in words: `in_progress` as "In progress". */
export function codeInWords(code: string): string {
  const words = code.replaceAll(/[_.]+/g, ' ').trim();
  return words.length === 0 ? '' : `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

/** One value as the export writes it; an empty cell for nothing. */
export function exportValue(
  value: unknown,
  kind: ExportColumnKind,
  copy: Pick<PrivacyExportCopy, 'yes' | 'no'>,
): string {
  if (value === null || value === undefined) return '';
  if (kind === 'yesNo') return value === true ? copy.yes : copy.no;
  if (kind === 'number' || kind === 'money') {
    const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
    if (!Number.isFinite(n)) return '';
    return kind === 'money' ? n.toFixed(2) : String(n);
  }
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  switch (kind) {
    case 'phone':
    case 'identity':
      return lastFourStarred(text);
    case 'text':
      return redactText(text);
    case 'code':
      return codeInWords(text);
    case 'time':
      return istTime(text);
    case 'date':
      return calendarDate(text);
    case 'email':
    case 'name':
      return maskTypedIdentity(text).text;
  }
}

/** A CSV cell: quoted when it holds a comma, a quote or a line break; never read as a formula. */
function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** A part's rows as CSV text: a heading line, then one line per row. */
export function exportCsv(
  section: PrivacyExportSection,
  rows: readonly Record<string, unknown>[],
  copy: PrivacyExportCopy,
): string {
  const columns = PRIVACY_EXPORT_COLUMNS[section];
  const lines = [columns.map(([column]) => csvCell(copy.header(section, column))).join(',')];
  for (const row of rows) {
    lines.push(
      columns.map(([column, kind]) => csvCell(exportValue(row[column], kind, copy))).join(','),
    );
  }
  return `${lines.join('\r\n')}\r\n`;
}

/** The byte order mark that lets a spreadsheet read the file as UTF-8. */
const BOM = '﻿';

export interface PrivacyExportArchive {
  bytes: Uint8Array;
  counts: PrivacyExportCounts;
  rows: number;
}

/**
 * The export archive: one CSV file per part that has rows, in the order of
 * `PRIVACY_EXPORT_SECTIONS`, the note first, then the files the person sent (`attachments`, each
 * under the name its `media` row gives). The counts are what the audit row records.
 */
export function buildPrivacyExport(
  records: PrivacyExportRecords,
  copy: PrivacyExportCopy,
  attachments: readonly { name: string; data: Uint8Array }[] = [],
): PrivacyExportArchive {
  const counts: PrivacyExportCounts = {};
  const files: { name: string; data: Uint8Array }[] = [];
  let rows = 0;
  for (const section of PRIVACY_EXPORT_SECTIONS) {
    const sectionRows = records[section] ?? [];
    if (sectionRows.length === 0) continue;
    counts[section] = sectionRows.length;
    rows += sectionRows.length;
    files.push({
      name: copy.fileName(section),
      data: Buffer.from(`${BOM}${exportCsv(section, sectionRows, copy)}`, 'utf8'),
    });
  }
  const note = {
    name: copy.noteName,
    data: Buffer.from(
      copy.note(counts, {
        leftOut: records.leftOut === true,
        askedByOthers: records.askedByOthers === true,
        askedOnOthers: records.askedOnOthers === true,
      }),
      'utf8',
    ),
  };
  return { bytes: zipArchive([note, ...files, ...attachments]), counts, rows };
}
