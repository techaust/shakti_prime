import type { CmcState } from '@shakti/contracts';
import { addDays } from './schedule';

/*
 * The CMC register's calendar (J11, docs/03-roadmap-appendix/phase4.md §9.1, PRD PRJ-07), as pure
 * functions on days in India (`YYYY-MM-DD`). `app.record_project_handover()`, `app.renew_cmc()`
 * and `app.cmc_reminders_run()` hold the same rules in SQL; `handover.test.ts` checks the two
 * agree on the boundary days.
 */

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

function parts(day: string): [number, number, number] {
  const match = DAY.exec(day);
  if (!match) throw new RangeError(`not a day: ${day}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

const pad = (n: number, width: number) => String(n).padStart(width, '0');

/**
 * The day `years` years after `day`, as PostgreSQL adds an interval of years: 29 February becomes
 * 28 February in a year that has no 29th.
 */
export function addYears(day: string, years: number): string {
  const [y, m, d] = parts(day);
  const year = y + years;
  const last = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return `${pad(year, 4)}-${pad(m, 2)}-${pad(Math.min(d, last), 2)}`;
}

/** A term's last day covered: the day before its last anniversary. */
export function cmcEndsOn(startsOn: string, years: number): string {
  return addDays(addYears(startsOn, years), -1);
}

/** The `year`th anniversary of a term's start (the last is the day after its end). */
export function cmcAnniversary(startsOn: string, year: number): string {
  return addYears(startsOn, year);
}

/** The term as the daily run reads it. */
export interface CmcTerm {
  state: CmcState;
  startsOn: string;
  endsOn: string;
  termYears: number;
  remindedYear: number;
}

/** What the daily run does to a live term on `today`: its move, if any, and the year it reminds. */
export interface CmcRunStep {
  to: CmcState;
  remindYear: number | null;
  last: boolean;
}

/**
 * The daily run on one live term: the latest anniversary `days` or fewer days away is reminded
 * once (a year already reminded, or an earlier one passed over, is not); the term expires the day
 * after its end, and falls due `days` days before it.
 */
export function cmcRunStep(term: CmcTerm, today: string, days: number): CmcRunStep {
  let remindYear: number | null = null;
  for (let year = term.termYears; year >= 1; year -= 1) {
    if (addDays(cmcAnniversary(term.startsOn, year), -days) <= today) {
      if (year > term.remindedYear) remindYear = year;
      break;
    }
  }
  const to: CmcState =
    today > term.endsOn
      ? 'expired'
      : term.state === 'active' && today >= addDays(term.endsOn, -days)
        ? 'due'
        : term.state;
  return { to, remindYear, last: remindYear !== null && remindYear === term.termYears };
}

/**
 * The first day of the term a renewal opens: the day after the old end for a term that is due,
 * or the renewal day (never before the day after the old end) for one that has expired.
 */
export function cmcRenewalStart(state: 'due' | 'expired', endsOn: string, today: string): string {
  const next = addDays(endsOn, 1);
  if (state === 'due') return next;
  return today > next ? today : next;
}
