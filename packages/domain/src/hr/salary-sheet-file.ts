import type {
  SalarySheetClaimDto,
  SalarySheetContentDto,
  SalarySheetLineDto,
} from '@shakti/contracts';
import ExcelJS, { type PaperSize } from 'exceljs';
import { WORKSHOP_DEFAULTS } from '../workshop-defaults';
import { salarySheetTotals } from './salary-sheet';

/** The workbook format's number for A4 (exceljs types it as an enum that exists only in its types). */
const A4 = 9 as unknown as PaperSize.A4;

// HR4 (docs/03-roadmap-appendix/phase5.md §9.1 point 7): the workbook of one version of a
// company's sheet, built from the version's frozen lines and the claims it takes, so a version's
// file always holds that version's lines. Every word comes from the message catalogue through the
// web layer (`SalarySheetWorkbookText`). Money is a number in an Indian rupee format, days and
// counts are numbers, and every text cell is a plain string, never a formula: a name such as
// `=1+1` stays text.

/** The columns of the people's worksheet, in order. */
export const SALARY_SHEET_COLUMNS = [
  'name',
  'office',
  'joinedOn',
  'leftOn',
  'shift',
  'scheduledDays',
  'daysPresent',
  'lateDays',
  'halfDays',
  'absentDays',
  'paidLeaveDays',
  'unpaidLeaveDays',
  'holidays',
  'weeklyOffDays',
  'undecidedDays',
  'extraTime',
  'dayOffWorkedDays',
  'incentiveAmount',
  'claimCount',
  'reimbursedAmount',
] as const;
export type SalarySheetColumn = (typeof SALARY_SHEET_COLUMNS)[number];

/** The columns of the claims' worksheet, in order. */
export const SALARY_SHEET_CLAIM_COLUMNS = [
  'name',
  'submittedOn',
  'approvedOn',
  'runMonth',
  'total',
] as const;
export type SalarySheetClaimColumn = (typeof SALARY_SHEET_CLAIM_COLUMNS)[number];

/** Every word of the workbook, from `hr.salarySheets.file.*` of the message catalogue. */
export interface SalarySheetWorkbookText {
  sheetName: string;
  claimsSheetName: string;
  /** The header block's labels. */
  company: string;
  month: string;
  version: string;
  madeOn: string;
  madeBy: string;
  workingDays: string;
  replaces: (version: number) => string;
  /** The header block's values, already in the reader's words (dates in India's time). */
  companyName: string;
  monthName: string;
  madeOnText: string;
  madeByName: string;
  /** A run's month as the reader reads it. */
  monthLabel: (month: string) => string;
  /** Shown in the shift column of a person with no shift set. */
  noShift: string;
  totals: string;
  columns: Readonly<Record<SalarySheetColumn, string>>;
  claimColumns: Readonly<Record<SalarySheetClaimColumn, string>>;
}

/** Indian rupees, with a minus sign when negative (an incentive taken back). */
const RUPEES = '[$₹-4009] #,##0.00;-[$₹-4009] #,##0.00';
const DAYS = '0.0';
const COUNT = '0';
const DATE = 'dd-mm-yyyy';
/** A duration in hours and minutes, beyond 24 hours. */
const HOURS = '[h]:mm';

/** A calendar date as Excel keeps it: midnight UTC of the date. */
function excelDate(date: string | null): Date | null {
  return date === null ? null : new Date(`${date}T00:00:00Z`);
}

const money = (value: string) => Number(value);

/** A duration in minutes as a fraction of a day, which `[h]:mm` shows as hours and minutes. */
const duration = (minutes: number | null) => (minutes === null ? null : minutes / 1440);

const FORMATS: Readonly<Partial<Record<SalarySheetColumn, string>>> = {
  joinedOn: DATE,
  leftOn: DATE,
  scheduledDays: DAYS,
  daysPresent: DAYS,
  lateDays: DAYS,
  halfDays: DAYS,
  absentDays: DAYS,
  paidLeaveDays: DAYS,
  unpaidLeaveDays: DAYS,
  holidays: DAYS,
  weeklyOffDays: DAYS,
  undecidedDays: DAYS,
  extraTime: HOURS,
  dayOffWorkedDays: DAYS,
  incentiveAmount: RUPEES,
  claimCount: COUNT,
  reimbursedAmount: RUPEES,
};

/** Column widths in characters: words and money wider, a count of days as narrow as its heading. */
const NARROW = 11;
const WIDTHS: Readonly<Partial<Record<SalarySheetColumn, number>>> = {
  name: 24,
  office: 16,
  shift: 14,
  incentiveAmount: 14,
  reimbursedAmount: 15,
};
const CLAIM_WIDTH = 18;
const HEADING_LINE_POINTS = 15;

/** The most lines a heading takes in a column `width` characters wide, broken between words. */
function headingLines(heading: string, width: number): number {
  let lines = 1;
  let used = 0;
  for (const word of heading.split(' ')) {
    if (used > 0 && used + 1 + word.length > width - 1) {
      lines += 1;
      used = word.length;
    } else {
      used += (used === 0 ? 0 : 1) + word.length;
    }
  }
  return lines;
}

/**
 * A sheet that reads and prints without rework: its headings wrapped, in a row that stays on the
 * screen and on every printed page with the first column (the name), landscape on A4, as wide as
 * one page.
 */
function readable(
  sheet: ExcelJS.Worksheet,
  heading: ExcelJS.Row,
  headings: readonly string[],
  widths: readonly number[],
): void {
  widths.forEach((width, i) => {
    sheet.getColumn(i + 1).width = width;
  });
  // A person's name and a label of the header block, whole on as many lines as they need: a row
  // with no height of its own grows with its wrapped cell when the sheet is opened.
  sheet.getColumn(1).eachCell((cell) => {
    cell.alignment = { wrapText: true };
  });
  heading.font = { bold: true };
  heading.alignment = { wrapText: true, vertical: 'top' };
  heading.height =
    HEADING_LINE_POINTS *
    Math.max(...headings.map((text, i) => headingLines(text, widths[i] ?? NARROW)));
  sheet.views = [{ state: 'frozen', xSplit: 1, ySplit: heading.number }];
  sheet.pageSetup = {
    ...sheet.pageSetup,
    paperSize: A4,
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printTitlesRow: `${String(heading.number)}:${String(heading.number)}`,
    printTitlesColumn: 'A:A',
  };
}

function lineRow(
  line: SalarySheetLineDto,
  text: SalarySheetWorkbookText,
): Record<SalarySheetColumn, string | number | Date | null> {
  return {
    name: line.name,
    office: line.office,
    joinedOn: excelDate(line.joinedOn),
    leftOn: excelDate(line.leftOn),
    shift: line.hasShift ? null : text.noShift,
    scheduledDays: line.scheduledDays,
    daysPresent: line.daysPresent,
    lateDays: line.lateDays,
    halfDays: line.halfDays,
    absentDays: line.absentDays,
    paidLeaveDays: line.paidLeaveDays,
    unpaidLeaveDays: line.unpaidLeaveDays,
    holidays: line.holidays,
    weeklyOffDays: line.weeklyOffDays,
    undecidedDays: line.undecidedDays,
    extraTime: duration(line.extraMinutes),
    dayOffWorkedDays: line.dayOffWorkedDays,
    incentiveAmount: money(line.incentiveAmount),
    claimCount: line.claimCount,
    reimbursedAmount: money(line.reimbursedAmount),
  };
}

function claimRow(
  claim: SalarySheetClaimDto,
  text: SalarySheetWorkbookText,
): Record<SalarySheetClaimColumn, string | number | Date | null> {
  return {
    name: claim.name,
    submittedOn: excelDate(claim.submittedOn),
    approvedOn: excelDate(claim.approvedOn),
    runMonth: text.monthLabel(claim.runMonth),
    total: money(claim.total),
  };
}

/**
 * Writes one row of values; a string is set as a plain string value, so Excel never reads it as a
 * formula, whatever it begins with.
 */
function addValues(
  sheet: ExcelJS.Worksheet,
  values: readonly (string | number | Date | null)[],
  formats: readonly (string | undefined)[] = [],
): ExcelJS.Row {
  const row = sheet.addRow([]);
  values.forEach((value, i) => {
    const cell = row.getCell(i + 1);
    cell.value = value;
    const format = formats[i];
    if (format !== undefined && value !== null && typeof value !== 'string') cell.numFmt = format;
  });
  return row;
}

/** The workbook of one version: its header, a row per person by name, the totals, the claims. */
export async function salarySheetWorkbook(
  content: SalarySheetContentDto,
  text: SalarySheetWorkbookText,
): Promise<Uint8Array> {
  const book = new ExcelJS.Workbook();
  // The file's own dates say when the version was made, not when the file was built.
  book.created = new Date(content.sheet.madeAt);
  book.modified = new Date(content.sheet.madeAt);

  const people = book.addWorksheet(text.sheetName);
  addValues(people, [text.company, text.companyName]);
  addValues(people, [text.month, text.monthName]);
  addValues(people, [text.version, content.sheet.version], [undefined, COUNT]);
  addValues(people, [text.madeOn, text.madeOnText]);
  addValues(people, [text.madeBy, text.madeByName]);
  addValues(
    people,
    [text.workingDays, WORKSHOP_DEFAULTS.hr.workingDaysPerMonth],
    [undefined, COUNT],
  );
  if (content.sheet.version > 1) {
    addValues(people, [text.replaces(content.sheet.version - 1), content.sheet.reason]);
  }
  addValues(people, []);
  const headings = SALARY_SHEET_COLUMNS.map((c) => text.columns[c]);
  const heading = addValues(people, headings);
  const formats = SALARY_SHEET_COLUMNS.map((c) => FORMATS[c]);
  for (const line of content.lines) {
    const row = lineRow(line, text);
    addValues(
      people,
      SALARY_SHEET_COLUMNS.map((c) => row[c]),
      formats,
    );
  }
  const totals = salarySheetTotals(content.lines);
  const totalRow = addValues(
    people,
    SALARY_SHEET_COLUMNS.map((c) => {
      switch (c) {
        case 'name':
          return text.totals;
        case 'office':
        case 'joinedOn':
        case 'leftOn':
        case 'shift':
          return null;
        case 'extraTime':
          return duration(totals.extraMinutes);
        case 'incentiveAmount':
        case 'reimbursedAmount':
          return money(totals[c]);
        default:
          return totals[c];
      }
    }),
    formats,
  );
  totalRow.font = { bold: true };
  readable(
    people,
    heading,
    headings,
    SALARY_SHEET_COLUMNS.map((c) => WIDTHS[c] ?? NARROW),
  );

  const claims = book.addWorksheet(text.claimsSheetName);
  const claimHeadings = SALARY_SHEET_CLAIM_COLUMNS.map((c) => text.claimColumns[c]);
  const claimHeading = addValues(claims, claimHeadings);
  const claimFormats = [undefined, DATE, DATE, undefined, RUPEES];
  for (const claim of content.claims) {
    const row = claimRow(claim, text);
    addValues(
      claims,
      SALARY_SHEET_CLAIM_COLUMNS.map((c) => row[c]),
      claimFormats,
    );
  }
  readable(
    claims,
    claimHeading,
    claimHeadings,
    SALARY_SHEET_CLAIM_COLUMNS.map(() => CLAIM_WIDTH),
  );

  return new Uint8Array(await book.xlsx.writeBuffer());
}
