// Leave to decide (docs/runs/phase7/vs-people.md point 17): the addresses, and who is away on which
// of fourteen days. Pure, so the pages and their tests share them.

import type { LeaveAwayDto, LeaveToDecideDto } from '@shakti/contracts';
import type { Route } from 'next';
import { daysLater, mondayOf } from './calendar-days';

export const LEAVE_TO_DECIDE_HREF: Route = '/hr/leave';
export const leaveRequestHref = (id: string): Route => `${LEAVE_TO_DECIDE_HREF}/${id}` as Route;

/** The two weeks a strip shows, from the Monday of `day`'s week. */
export function twoWeeksFrom(day: string): string[] {
  const monday = mondayOf(day);
  return Array.from({ length: 14 }, (_, i) => daysLater(monday, i));
}

export interface AwaySpell {
  state: 'approved' | 'waits';
  from: string;
  to: string;
}

export interface AwayPerson {
  employeeId: string;
  name: string;
  spells: AwaySpell[];
}

/** Everybody away on some of the days, approved or asked for, the first to go first. */
export function awayInWeeks(
  days: readonly string[],
  away: LeaveAwayDto['people'],
  waiting: readonly Pick<LeaveToDecideDto, 'employeeId' | 'employeeName' | 'fromDate' | 'toDate'>[],
): AwayPerson[] {
  const first = days[0] ?? '';
  const last = days.at(-1) ?? '';
  const spells = [
    ...waiting
      .filter((r) => r.fromDate <= last && r.toDate >= first)
      .map((r) => ({
        employeeId: r.employeeId,
        name: r.employeeName,
        spell: { state: 'waits' as const, from: r.fromDate, to: r.toDate },
      })),
    ...away.map((a) => ({
      employeeId: a.employeeId,
      name: a.name,
      spell: { state: 'approved' as const, from: a.fromDate, to: a.toDate },
    })),
  ].sort((a, b) => a.spell.from.localeCompare(b.spell.from) || a.name.localeCompare(b.name));
  const people = new Map<string, AwayPerson>();
  for (const { employeeId, name, spell } of spells) {
    const person = people.get(employeeId) ?? { employeeId, name, spells: [] };
    person.spells.push(spell);
    people.set(employeeId, person);
  }
  return [...people.values()];
}
