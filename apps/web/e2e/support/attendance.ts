// HR2's journeys (`e2e/attendance.spec.ts`) and their seed (`e2e/setup/attendance.ts`): the HR
// journeys' asker (the tele-caller) and her team lead on company 1's staff, the asker on a working
// pattern of the seed's own with no day off, archived so no list of shifts shows it. Per project,
// three recent past days of its own, so the three projects never decide the same row: a late
// check-in, an absent day, and a check-in away from the office waiting for review. Every time and
// name is a test value for these journeys alone.
import type { ProjectName } from './users';

export const ATTENDANCE_JOURNEY = {
  entityId: 1,
  shift: { name: 'Journey attendance pattern', start: '09:30', end: '18:00', grace: 10 },
  /** The late check-in's time, past the grace. */
  lateAt: '10:05',
  /** The late day's check-out, a full day after it. */
  lateOutAt: '18:30',
  /** The time of the check-in waiting for review. */
  waitingAt: '09:25',
  /** How many days before the seed's day in India each project's three days are. */
  daysBack: {
    'desktop-light': { late: 2, absent: 3, waiting: 4 },
    'desktop-dark': { late: 5, absent: 6, waiting: 7 },
    phone: { late: 8, absent: 9, waiting: 10 },
  } satisfies Record<ProjectName, { late: number; absent: number; waiting: number }>,
  /** The selfies' keys, by which the seed finds the check-ins it wrote before. */
  selfieKeyPrefix: 'journey/attendance/',
  /** The start of the name of each office HR › Offices' journey adds, which the seed removes. */
  officePrefix: 'Journey office ',
} as const;

/** Per project, the days the seed wrote (`YYYY-MM-DD`, India). */
export type AttendanceJourneySeed = Record<
  ProjectName,
  { late: string; absent: string; waiting: string }
>;
