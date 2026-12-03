// HR › Salary sheet for the CA (HR4, docs/03-roadmap-appendix/phase5.md §9.1 point 12): the pages'
// addresses and the parts of the address they read. Pure functions, so the pages, the download
// route and their tests share them; a month is `YYYY-MM`, as the contracts take it.

import type { Route } from 'next';
import { monthIsOver } from './stock-valuation';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The longest `?cursor=` the pages pass on: the queries' own cursors are well inside it. */
const CURSOR_MAX = 400;

/** A company's months, from the newest, or from after `cursor` when given. */
export function salarySheetsHref(entityId: number, cursor?: string | null): Route {
  const params = new URLSearchParams({ company: String(entityId) });
  if (cursor !== undefined && cursor !== null) params.set('cursor', cursor);
  return `/hr/salary-sheets?${params.toString()}` as Route;
}

/** A month's page: its versions, and with `check` the month as it would be made now. */
export function salarySheetMonthHref(
  entityId: number,
  month: string,
  options: { check?: boolean; cursor?: string | null } = {},
): Route {
  const params = new URLSearchParams({ company: String(entityId) });
  if (options.check === true) params.set('check', '1');
  if (options.cursor !== undefined && options.cursor !== null) {
    params.set('cursor', options.cursor);
  }
  return `/hr/salary-sheets/${month}?${params.toString()}` as Route;
}

/** A version's stored workbook, answered as an attachment by the download route. */
export function salarySheetFileHref(entityId: number, month: string, sheetId: string): string {
  const params = new URLSearchParams({ company: String(entityId), sheet: sheetId });
  return `/hr/salary-sheets/${month}/file?${params.toString()}`;
}

/** The month of the address (`2026-10`) when it names one, else undefined. */
export function salarySheetMonthParam(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' && MONTH.test(value) ? value : undefined;
}

/** The `?cursor=` of the address, or null. */
export function salarySheetCursorParam(value: string | string[] | undefined): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= CURSOR_MAX
    ? value
    : null;
}

/** Whether the address asks for the month to be checked (`?check=1`). */
export function salarySheetCheckParam(value: string | string[] | undefined): boolean {
  return value === '1';
}

/** Whether a month's sheet may be made: the month is over in India by `current`. */
export function salarySheetMonthOver(month: string, current: string): boolean {
  return monthIsOver(month, current);
}

/**
 * A time beyond the shift in minutes as hours and minutes, `7:05` for 425 minutes, as the
 * workbook's `[h]:mm` cells show it; empty for a person with no days in the month.
 */
export function hoursAndMinutes(minutes: number | null): string {
  if (minutes === null) return '';
  const hours = Math.floor(minutes / 60);
  return `${String(hours)}:${String(minutes % 60).padStart(2, '0')}`;
}

/** A number of days as people read it: `3`, `2.5`; empty for a person with no days. */
export function dayCount(value: number | null): string {
  if (value === null) return '';
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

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
