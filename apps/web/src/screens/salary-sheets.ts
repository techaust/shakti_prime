// HR › Salary sheet for the CA (HR4, docs/03-roadmap-appendix/phase5.md §9.1 point 12): the pages'
// addresses and the parts of the address they read. Pure functions, so the pages, the download
// route and their tests share them; a month is `YYYY-MM`, as the contracts take it.

import type { SalarySheetStaffPerson, SalarySheetWarningsDto } from '@shakti/contracts';
import type { Route } from 'next';
import { withQuery } from './grown-list';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** A company's months, the newest first: the company when the address must name it. */
export const salarySheetsHref = (company?: string, show?: string): Route =>
  withQuery('/hr/salary-sheets', { company, show });

/** A month's page: what to look at, the month as it would be made now, and its versions. */
export const salarySheetMonthHref = (
  company: string | number | undefined,
  month: string,
  show?: string,
): Route =>
  withQuery(`/hr/salary-sheets/${month}`, {
    company: company === undefined ? undefined : String(company),
    show,
  });

/** A version's stored workbook, answered as an attachment by the download route. */
export function salarySheetFileHref(entityId: number, month: string, sheetId: string): string {
  const params = new URLSearchParams({ company: String(entityId), sheet: sheetId });
  return `/hr/salary-sheets/${month}/file?${params.toString()}`;
}

/** The month of the address (`2026-10`) when it names one, else undefined. */
export function salarySheetMonthParam(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' && MONTH.test(value) ? value : undefined;
}

/** How many things to look at before a sheet is made: a person counts once for each. */
export const thingsToLookAt = (warnings: SalarySheetWarningsDto): number =>
  warnings.payeesNotOnStaff.length +
  warnings.undecidedPeople +
  warnings.noShiftPeople +
  warnings.waitingPeople +
  warnings.leaveAskedPeople +
  warnings.neverInPeople;

/**
 * Who of a company's month is on another company's staff on one day of it at least. Somebody who
 * moved, off one staff the day before they joined the other, never was: no day counts twice.
 */
export const onBothStaffs = (
  here: readonly SalarySheetStaffPerson[],
  there: readonly SalarySheetStaffPerson[],
): SalarySheetStaffPerson[] =>
  here.filter((p) => there.some((o) => o.userId === p.userId && o.from <= p.to && p.from <= o.to));

/**
 * The workbook's file name from the catalogue's words (the company's name, "salary inputs", the
 * month and the version), without the characters a file system refuses, ending in `.xlsx`.
 */
export function salarySheetFileName(words: string): string {
  const cleaned = Array.from(words)
    .filter((c) => {
      const code = c.charCodeAt(0);
      return code >= 32 && code !== 127 && !'/\\:*?"<>|'.includes(c);
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 190)
    .trim();
  return `${cleaned}.xlsx`;
}
