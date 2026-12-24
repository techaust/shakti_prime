import type { SalarySheetContentDto, SalarySheetLineDto } from '@shakti/contracts';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { WORKSHOP_DEFAULTS } from '../workshop-defaults';
import {
  SALARY_SHEET_CLAIM_COLUMNS,
  SALARY_SHEET_COLUMNS,
  salarySheetWorkbook,
  type SalarySheetWorkbookText,
} from './salary-sheet-file';

// The words are the test's own: the real ones come from the message catalogue through the web.
const TEXT: SalarySheetWorkbookText = {
  sheetName: 'People',
  claimsSheetName: 'Claims',
  company: 'Company',
  month: 'Month',
  version: 'Version',
  madeOn: 'Made on',
  madeBy: 'Made by',
  workingDays: 'Standard working days in a month',
  replaces: (n) => `Replaces version ${String(n)}`,
  companyName: 'Shakti Supreme',
  monthName: 'November 2026',
  madeOnText: '2 December 2026',
  madeByName: 'HR Admin',
  monthLabel: (m) => `month ${m}`,
  noShift: 'No shift set',
  totals: 'Totals',
  columns: Object.fromEntries(SALARY_SHEET_COLUMNS.map((c) => [c, `col ${c}`])) as Record<
    (typeof SALARY_SHEET_COLUMNS)[number],
    string
  >,
  claimColumns: Object.fromEntries(
    SALARY_SHEET_CLAIM_COLUMNS.map((c) => [c, `claim ${c}`]),
  ) as Record<(typeof SALARY_SHEET_CLAIM_COLUMNS)[number], string>,
};

const person = (n: number, over: Partial<SalarySheetLineDto> = {}): SalarySheetLineDto => ({
  employeeId: `01900000-0000-7000-8000-00000000000${String(n)}`,
  name: `Person ${String(n)}`,
  office: 'Jaipur',
  joinedOn: null,
  leftOn: null,
  hasShift: true,
  employed: true,
  scheduledDays: 26,
  daysPresent: 24.5,
  lateDays: 2,
  halfDays: 1,
  absentDays: 1,
  paidLeaveDays: 0,
  unpaidLeaveDays: 0,
  holidays: 0,
  weeklyOffDays: 4,
  undecidedDays: 0,
  dayOffWorkedDays: 1,
  extraMinutes: 90,
  incentiveAmount: '1500.00',
  claimCount: 1,
  reimbursedAmount: '250.50',
  ...over,
});

const CONTENT: SalarySheetContentDto = {
  sheet: {
    id: '01900000-0000-7000-8000-0000000000aa',
    entityId: 1,
    month: '2026-11',
    version: 2,
    reason: 'A day corrected after the first sheet',
    peopleCount: 3,
    fileStored: false,
    madeAt: '2026-12-02T06:00:00.000Z',
    madeByName: 'HR Admin',
  },
  lines: [
    person(1, { name: '=1+1', hasShift: false }),
    person(2, { joinedOn: '2026-11-16', incentiveAmount: '-200.00' }),
    person(3, {
      employed: false,
      scheduledDays: null,
      daysPresent: null,
      lateDays: null,
      halfDays: null,
      absentDays: null,
      paidLeaveDays: null,
      unpaidLeaveDays: null,
      holidays: null,
      weeklyOffDays: null,
      undecidedDays: null,
      dayOffWorkedDays: null,
      extraMinutes: null,
      claimCount: 0,
      reimbursedAmount: '0.00',
    }),
  ],
  claims: [
    {
      claimId: '01900000-0000-7000-8000-0000000000c1',
      employeeId: '01900000-0000-7000-8000-000000000001',
      name: '=1+1',
      submittedOn: '2026-10-28',
      approvedOn: '2026-10-30',
      runMonth: '2026-10',
      total: '250.50',
    },
    {
      claimId: '01900000-0000-7000-8000-0000000000c2',
      employeeId: '01900000-0000-7000-8000-000000000002',
      name: 'Person 2',
      submittedOn: '2026-11-03',
      approvedOn: '2026-11-05',
      runMonth: '2026-11',
      total: '250.50',
    },
  ],
};

/** A worksheet of the book by its name. */
function sheetOf(book: ExcelJS.Workbook, name: string): ExcelJS.Worksheet {
  const sheet = book.getWorksheet(name);
  if (sheet === undefined) throw new Error(`no worksheet ${name}`);
  return sheet;
}

async function readBack(bytes: Uint8Array) {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes as unknown as ArrayBuffer);
  return book;
}

describe('salarySheetWorkbook', () => {
  it('reads and prints without rework: headings wrapped and frozen, landscape, one page wide', async () => {
    const long = {
      ...TEXT,
      columns: { ...TEXT.columns, dayOffWorkedDays: 'Days worked on a day off' },
    };
    const book = await readBack(await salarySheetWorkbook(CONTENT, long));
    for (const [name, first] of [
      ['People', 'col name'],
      ['Claims', 'claim name'],
    ] as const) {
      const sheet = sheetOf(book, name);
      let at = 0;
      sheet.eachRow((row, n) => {
        if (row.getCell(1).value === first) at = n;
      });
      expect(at).toBeGreaterThan(0);
      const heading = sheet.getRow(at);
      expect(heading.getCell(1).alignment).toMatchObject({ wrapText: true });
      // The headings and the names stay on the screen, and on each printed page.
      expect(sheet.views).toEqual([
        expect.objectContaining({ state: 'frozen', xSplit: 1, ySplit: at }),
      ]);
      expect(sheet.pageSetup).toMatchObject({
        orientation: 'landscape',
        paperSize: 9,
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        printTitlesRow: `${String(at)}:${String(at)}`,
        printTitlesColumn: 'A:A',
      });
      // Tall enough for its longest heading: "Days worked on a day off" takes three lines.
      expect(heading.height).toBe(name === 'People' ? 45 : 15);
    }
  });

  it('wraps a long name and a long label of the header, never cutting them', async () => {
    const name = 'Mahendra Pratap Singh Shekhawat of the Jaipur office';
    const [line, claim] = [person(1, { name }), CONTENT.claims[0]];
    if (claim === undefined) throw new Error('a claim');
    const content = { ...CONTENT, lines: [line], claims: [{ ...claim, name }] };
    const book = await readBack(await salarySheetWorkbook(content, TEXT));
    for (const [sheet, texts] of [
      ['People', [TEXT.workingDays, name, TEXT.totals]],
      ['Claims', [name]],
    ] as const) {
      const wrapped: unknown[] = [];
      sheetOf(book, sheet)
        .getColumn(1)
        .eachCell((cell) => {
          if (cell.style.alignment?.wrapText === true) wrapped.push(cell.value);
        });
      expect(wrapped).toEqual(expect.arrayContaining([...texts]));
    }
    // No row but the heading has a height of its own, so each grows with its name when opened.
    const heights: number[] = [];
    sheetOf(book, 'People').eachRow((row, n) => {
      if ((row.height as number | undefined) !== undefined) heights.push(n);
    });
    expect(heights).toHaveLength(1);
  });

  it('writes the header, one row per line in order, then the totals', async () => {
    const book = await readBack(await salarySheetWorkbook(CONTENT, TEXT));
    const people = sheetOf(book, 'People');
    const rows: unknown[][] = [];
    people.eachRow({ includeEmpty: true }, (row) => {
      rows.push((row.values as unknown[]).slice(1));
    });
    expect(rows[0]).toEqual(['Company', 'Shakti Supreme']);
    expect(rows[1]).toEqual(['Month', 'November 2026']);
    expect(rows[2]).toEqual(['Version', 2]);
    expect(rows[5]).toEqual([
      'Standard working days in a month',
      WORKSHOP_DEFAULTS.hr.workingDaysPerMonth,
    ]);
    expect(rows[6]).toEqual(['Replaces version 1', 'A day corrected after the first sheet']);
    const heading = rows.findIndex((r) => r[0] === 'col name');
    expect(rows[heading]).toEqual(SALARY_SHEET_COLUMNS.map((c) => `col ${c}`));
    const body = rows.slice(heading + 1);
    expect(body.map((r) => r[0])).toEqual(['=1+1', 'Person 2', 'Person 3', 'Totals']);
    // The first person's shift column says none is set; days and money are numbers.
    const col = (c: (typeof SALARY_SHEET_COLUMNS)[number]) => SALARY_SHEET_COLUMNS.indexOf(c);
    expect(body[0]?.[col('shift')]).toBe('No shift set');
    expect(body[0]?.[col('daysPresent')]).toBe(24.5);
    expect(body[1]?.[col('incentiveAmount')]).toBe(-200);
    expect(body[1]?.[col('joinedOn')]).toEqual(new Date('2026-11-16T00:00:00Z'));
    // A person paid in the month who was not employed in it: no day figures.
    expect(body[2]?.[col('daysPresent')]).toBeUndefined();
    // The totals.
    expect(body[3]?.[col('daysPresent')]).toBe(49);
    expect(body[3]?.[col('incentiveAmount')]).toBe(2800);
    expect(body[3]?.[col('claimCount')]).toBe(2);
    expect(body[3]?.[col('reimbursedAmount')]).toBe(501);
    // 180 minutes as a fraction of a day; exceljs reads an `[h]:mm` cell back as a time after
    // Excel's day zero.
    expect(body[3]?.[col('extraTime')]).toEqual(new Date(Date.UTC(1899, 11, 30, 3, 0)));
  });

  it('keeps a name beginning with = as text, never a formula', async () => {
    const book = await readBack(await salarySheetWorkbook(CONTENT, TEXT));
    const people = sheetOf(book, 'People');
    let found: ExcelJS.Cell | undefined;
    people.eachRow((row) => {
      if (row.getCell(1).value === '=1+1') found = row.getCell(1);
    });
    expect(found?.type).toBe(ExcelJS.ValueType.String);
    expect(found?.formula).toBeUndefined();
  });

  it('formats money in rupees and time beyond the shift in hours and minutes', async () => {
    const book = await readBack(await salarySheetWorkbook(CONTENT, TEXT));
    const people = sheetOf(book, 'People');
    const heading = people.getRow(9);
    expect(heading.getCell(1).value).toBe('col name');
    const first = people.getRow(10);
    const at = (c: (typeof SALARY_SHEET_COLUMNS)[number]) => SALARY_SHEET_COLUMNS.indexOf(c) + 1;
    expect(first.getCell(at('incentiveAmount')).numFmt).toContain('₹');
    expect(first.getCell(at('extraTime')).numFmt).toBe('[h]:mm');
  });

  it('lists each claim once on its own worksheet', async () => {
    const book = await readBack(await salarySheetWorkbook(CONTENT, TEXT));
    const claims = sheetOf(book, 'Claims');
    const rows: unknown[][] = [];
    claims.eachRow((row) => {
      rows.push((row.values as unknown[]).slice(1));
    });
    expect(rows[0]).toEqual(SALARY_SHEET_CLAIM_COLUMNS.map((c) => `claim ${c}`));
    expect(rows.slice(1)).toEqual([
      [
        '=1+1',
        new Date('2026-10-28T00:00:00Z'),
        new Date('2026-10-30T00:00:00Z'),
        'month 2026-10',
        250.5,
      ],
      [
        'Person 2',
        new Date('2026-11-03T00:00:00Z'),
        new Date('2026-11-05T00:00:00Z'),
        'month 2026-11',
        250.5,
      ],
    ]);
  });

  it('writes no replaced-version line on the first version', async () => {
    const first = { ...CONTENT, sheet: { ...CONTENT.sheet, version: 1, reason: null } };
    const book = await readBack(await salarySheetWorkbook(first, TEXT));
    const people = sheetOf(book, 'People');
    expect(people.getRow(7).getCell(1).value).toBeNull();
    expect(people.getRow(8).getCell(1).value).toBe('col name');
  });
});
