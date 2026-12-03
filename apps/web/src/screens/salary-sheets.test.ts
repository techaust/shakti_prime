import { describe, expect, it } from 'vitest';
import {
  dayCount,
  hoursAndMinutes,
  salarySheetCheckParam,
  salarySheetCursorParam,
  salarySheetFileHref,
  salarySheetFileName,
  salarySheetMonthHref,
  salarySheetMonthOver,
  salarySheetMonthParam,
  salarySheetsHref,
} from './salary-sheets';

describe('the salary sheet pages’ addresses', () => {
  it('names the company, and the earlier months when asked', () => {
    expect(salarySheetsHref(2)).toBe('/hr/salary-sheets?company=2');
    expect(salarySheetsHref(2, 'abc')).toBe('/hr/salary-sheets?company=2&cursor=abc');
    expect(salarySheetsHref(2, null)).toBe('/hr/salary-sheets?company=2');
  });

  it('opens a month, checked and paged when asked', () => {
    expect(salarySheetMonthHref(1, '2026-10')).toBe('/hr/salary-sheets/2026-10?company=1');
    expect(salarySheetMonthHref(1, '2026-10', { check: true, cursor: 'x y' })).toBe(
      '/hr/salary-sheets/2026-10?company=1&check=1&cursor=x+y',
    );
  });

  it('downloads a version by the company and the version', () => {
    expect(salarySheetFileHref(3, '2026-09', '0190a0b0-0000-7000-8000-000000000001')).toBe(
      '/hr/salary-sheets/2026-09/file?company=3&sheet=0190a0b0-0000-7000-8000-000000000001',
    );
  });
});

describe('the parts of the address the pages read', () => {
  it('takes a month only as YYYY-MM', () => {
    expect(salarySheetMonthParam('2026-10')).toBe('2026-10');
    for (const value of ['2026-13', '2026-1', '26-10', undefined, ['2026-10']]) {
      expect(salarySheetMonthParam(value)).toBeUndefined();
    }
  });

  it('takes a cursor of a sensible length, and the check only as 1', () => {
    expect(salarySheetCursorParam('abc')).toBe('abc');
    expect(salarySheetCursorParam('')).toBeNull();
    expect(salarySheetCursorParam('a'.repeat(401))).toBeNull();
    expect(salarySheetCursorParam(['abc'])).toBeNull();
    expect(salarySheetCheckParam('1')).toBe(true);
    expect(salarySheetCheckParam('yes')).toBe(false);
    expect(salarySheetCheckParam(undefined)).toBe(false);
  });

  it('offers to make a sheet only for a month over in India', () => {
    expect(salarySheetMonthOver('2026-10', '2026-11')).toBe(true);
    expect(salarySheetMonthOver('2026-11', '2026-11')).toBe(false);
    expect(salarySheetMonthOver('2026-12', '2026-11')).toBe(false);
  });
});

describe('the figures as the month page shows them', () => {
  it('shows time beyond the shift in hours and minutes', () => {
    expect(hoursAndMinutes(425)).toBe('7:05');
    expect(hoursAndMinutes(0)).toBe('0:00');
    expect(hoursAndMinutes(3000)).toBe('50:00');
    expect(hoursAndMinutes(null)).toBe('');
  });

  it('shows days in halves', () => {
    expect(dayCount(3)).toBe('3');
    expect(dayCount(2.5)).toBe('2.5');
    expect(dayCount(null)).toBe('');
  });
});

describe('salarySheetFileName', () => {
  it('ends in .xlsx and leaves out what a file system refuses', () => {
    expect(salarySheetFileName('Shakti Supreme salary inputs October 2026 version 2')).toBe(
      'Shakti Supreme salary inputs October 2026 version 2.xlsx',
    );
    expect(salarySheetFileName('A/B: "C"  salary\tinputs')).toBe('AB C salaryinputs.xlsx');
    expect(salarySheetFileName('x'.repeat(300))).toHaveLength(195);
  });
});
