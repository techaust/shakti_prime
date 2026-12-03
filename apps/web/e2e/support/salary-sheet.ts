// What HR4's salary sheet journey (`e2e/salary-sheet.spec.ts`) and its seed
// (`e2e/setup/salary-sheet.ts`) agree on. No database code here, so the journey runs inside the
// Linux snapshot container too. Every name, figure and day is a test value for the journeys alone,
// never a client figure.
import type { ProjectName, SignedInRole } from './users';

/**
 * Per project a company of its own, so no two projects make the same company's sheet and no
 * project's sheet takes another's reimbursement run (a sheet takes every run of its company not yet
 * taken up to its month); a month of its own, some months back; a person of its own, on the staff
 * list from that month's first day; and who downloads the version once made: Accounts of the company
 * where the journeys have one, else the Executive.
 */
export const SALARY_SHEET_JOURNEY: Record<
  ProjectName,
  {
    entityId: number;
    company: string;
    monthsBack: number;
    person: string;
    downloader: SignedInRole;
  }
> = {
  'desktop-light': {
    entityId: 2,
    company: 'Shakti Motor Pumps',
    monthsBack: 2,
    person: 'Bhanwar Lal Saini',
    downloader: 'journeyAccounts',
  },
  'desktop-dark': {
    entityId: 3,
    company: 'Agro Solar Hub',
    monthsBack: 3,
    person: 'Sohan Lal Kumawat',
    downloader: 'executive',
  },
  phone: {
    entityId: 4,
    company: 'RCREF',
    monthsBack: 4,
    person: 'Kamla Devi Prajapat',
    downloader: 'executive',
  },
};

/** The seeded figures every project's person has in their month. */
export const SALARY_SHEET_FIGURES = {
  /** One released incentive, in rupees. */
  incentive: '1500.00',
  /** One claim reimbursed in the month's run, in rupees. */
  claim: '750.00',
  /** The late day's times in India. */
  lateIn: '10:00',
  lateOut: '18:30',
  /** The correction HR approves in the third journey, of an absent day. */
  correctionIn: '09:30',
  correctionOut: '18:00',
} as const;

const IST_OFFSET_MS = 330 * 60_000;

/** `YYYY-MM` of the month `back` months before the current one in India. */
export function journeyMonth(back: number, now: Date = new Date()): string {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const index = ist.getUTCFullYear() * 12 + ist.getUTCMonth() - back;
  return `${String(Math.floor(index / 12))}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** The days of `month` (`YYYY-MM`) from the 1st to the last. */
function daysOf(month: string): string[] {
  const [year = 0, mon = 1] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return Array.from({ length: last }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

/** Monday 1 to Sunday 7 of a calendar day. */
function isoWeekday(day: string): number {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

/**
 * The person's days in `month`, on a shift with Sunday off: the first working day after the 1st is
 * late, the next a day of paid leave, then a day of unpaid leave, then a holiday of the company,
 * then a day absent that HR approves a correction of in the third journey.
 */
export function journeyDays(month: string): {
  first: string;
  last: string;
  /** The next month's first day. */
  next: string;
  late: string;
  paidLeave: string;
  unpaidLeave: string;
  holiday: string;
  corrected: string;
} {
  const all = daysOf(month);
  const working = all.slice(1).filter((d) => isoWeekday(d) !== 7);
  const [late = '', paidLeave = '', unpaidLeave = '', holiday = '', corrected = ''] = working;
  const [year = 0, mon = 1] = month.split('-').map(Number);
  return {
    first: all[0] ?? '',
    last: all.at(-1) ?? '',
    next: new Date(Date.UTC(year, mon, 1)).toISOString().slice(0, 10),
    late,
    paidLeave,
    unpaidLeave,
    holiday,
    corrected,
  };
}

/** `2026-10-07` as the screens show a date: `07-10-2026`. */
export function shownDate(day: string): string {
  const [y = '', m = '', d = ''] = day.split('-');
  return `${d}-${m}-${y}`;
}
