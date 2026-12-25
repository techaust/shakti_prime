import { describe, expect, it } from 'vitest';
import {
  onBothStaffs,
  salarySheetFileHref,
  salarySheetFileName,
  salarySheetMonthHref,
  salarySheetMonthParam,
  salarySheetsHref,
  thingsToLookAt,
} from './salary-sheets';

describe('the salary sheet pages’ addresses', () => {
  it('name the company only when they must, and how much of the list', () => {
    expect(salarySheetsHref()).toBe('/hr/salary-sheets');
    expect(salarySheetsHref('2', '3')).toBe('/hr/salary-sheets?company=2&show=3');
    expect(salarySheetMonthHref(undefined, '2026-10')).toBe('/hr/salary-sheets/2026-10');
    expect(salarySheetMonthHref(1, '2026-10', '2')).toBe(
      '/hr/salary-sheets/2026-10?company=1&show=2',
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
});

describe('who is on two companies’ staff', () => {
  const on = (userId: string, from: string, to: string) => ({
    employeeId: `${userId} ${from}`,
    name: userId,
    userId,
    from: `2026-11-${from}`,
    to: `2026-11-${to}`,
  });

  it('is somebody with one day at least on both, and nobody who moved', () => {
    const here = [on('a', '01', '15')];
    const named = (...there: ReturnType<typeof on>[]) => onBothStaffs(here, there).length;
    expect(named(on('a', '16', '30'))).toBe(0);
    expect(named(on('a', '15', '30'))).toBe(1);
    expect(named(on('a', '01', '30'))).toBe(1);
    expect(named(on('a', '05', '06'))).toBe(1);
    expect(named(on('b', '01', '30'))).toBe(0);
    expect(named()).toBe(0);
  });

  it('holds the month’s first and last day, whichever staff came first', () => {
    const [first, rest] = [on('a', '01', '01'), on('a', '02', '30')];
    expect(onBothStaffs([first], [rest])).toEqual([]);
    expect(onBothStaffs([rest], [first])).toEqual([]);
    expect(onBothStaffs([first], [on('a', '01', '30')])).toEqual([first]);
    expect(onBothStaffs([on('a', '30', '30')], [rest])).toHaveLength(1);
  });

  it('names somebody once who left and came back there', () => {
    const here = [on('a', '01', '30')];
    expect(onBothStaffs(here, [on('a', '01', '05'), on('a', '20', '30')])).toEqual(here);
  });
});

describe('what to look at before a sheet is made', () => {
  const person = (n: number) => ({ employeeId: `e${String(n)}`, name: `Person ${String(n)}` });
  const waiting = (n: number) => ({ ...person(n), forOthers: false });
  const nothing = {
    undecidedPeople: 0,
    noShiftPeople: 0,
    waitingPeople: 0,
    waitingRegularisations: 0,
    leaveAskedPeople: 0,
    neverInPeople: 0,
    payeesNotOnStaff: [],
    undecided: [],
    noShift: [],
    waiting: [],
    leaveAsked: [],
    neverIn: [],
  };

  it('counts a person once for each thing, beyond the names the lists hold', () => {
    expect(thingsToLookAt(nothing)).toBe(0);
    expect(
      thingsToLookAt({
        ...nothing,
        undecidedPeople: 60,
        undecided: [{ ...waiting(1), counted: true }],
        noShiftPeople: 1,
        noShift: [person(1)],
        // Two corrections of one person.
        waitingPeople: 1,
        waitingRegularisations: 2,
        waiting: [waiting(2)],
        leaveAskedPeople: 55,
        leaveAsked: [waiting(1)],
        neverInPeople: 1,
        neverIn: [person(4)],
        payeesNotOnStaff: [{ userId: 'u1', name: 'Person 3', employeeId: null }],
      }),
    ).toBe(119);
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
