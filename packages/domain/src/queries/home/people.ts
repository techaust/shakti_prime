import { DomainError, HomePeopleDto } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import type { AttendanceDay, AttendanceShift } from '../../hr/attendance-day';
import {
  attendanceShifts,
  loadAttendanceDays,
  type AttendanceCheckIn,
} from '../../hr/attendance-load';
import { addDays, istMidnight } from '../../projects/schedule';
import {
  homeToday,
  oneCompany,
  readList,
  waitingPage,
  waitingParts,
  type HomeCtx,
} from './waiting';

/** The most people `app.attendance_roster()` answers in one call. */
const ROSTER_PAGE = 200;

interface RosterRow {
  id: string;
  name: string;
  shift_id: string | null;
  joined_on: string;
  left_on: string | null;
}

/** Everybody who works for the company on a day, as the attendance definer answers them. */
async function roster(ctx: HomeCtx, entityId: number, day: string): Promise<RosterRow[]> {
  const people: RosterRow[] = [];
  for (;;) {
    const last = people.at(-1);
    const rows = (await ctx.tx.execute(sql`
      select id, name, shift_id, joined_on::text as joined_on, left_on::text as left_on
        from app.attendance_roster(${entityId}::smallint, ${last?.name ?? null}::text,
                                   ${last?.id ?? null}::uuid, ${ROSTER_PAGE}::integer, ${day}::date)`)) as unknown as RosterRow[];
    people.push(...rows);
    if (rows.length < ROSTER_PAGE) return people.filter((p) => p.joined_on <= day);
  }
}

type Whereabouts =
  'atWork' | 'goneHome' | 'onLeave' | 'dayOff' | 'noShift' | 'startsLater' | 'notIn';

const shiftStart = (day: string, shift: AttendanceShift) =>
  new Date(`${day}T${shift.startTime}:00+05:30`);
const overnight = (shift: AttendanceShift) => shift.endTime <= shift.startTime;

/** What says where a person is: yesterday and today as they would close, and their shift. */
export interface PersonDays {
  yesterday: AttendanceDay;
  today: AttendanceDay;
  checkIns: ReadonlyMap<string, Pick<AttendanceCheckIn, 'type' | 'occurredAt' | 'review'>>;
  shift: AttendanceShift | null;
  joinedOn: string;
}

/**
 * Where a person is at `now`, and since when they are expected. A night shift that began yesterday
 * is judged by its own day until that day ends. Their last check-in or check-out decides first, one
 * still under review included and a rejected one not; then an approved correction; then the day's
 * own status says leave and days off; then the shift says whether they are due yet.
 */
export function whereabouts(
  person: PersonDays,
  now: Date,
): { where: Whereabouts; from: Date | null } {
  const { shift, checkIns } = person;
  const lastNight =
    shift !== null &&
    overnight(shift) &&
    person.joinedOn <= person.yesterday.date &&
    now < person.yesterday.window.end;
  const day = lastNight ? person.yesterday : person.today;
  const from = shift === null ? null : shiftStart(day.date, shift);
  const is = (where: Whereabouts) => ({ where, from });
  const last = day.checkInIds
    .flatMap((id) => checkIns.get(id) ?? [])
    .filter((c) => c.review !== 'rejected' && c.occurredAt <= now)
    .at(-1);
  if (last !== undefined) {
    return is(last.type === 'office_in' || last.type === 'site_in' ? 'atWork' : 'goneHome');
  }
  if (day.firstInAt !== null && day.firstInAt <= now) {
    return is(day.lastOutAt !== null && day.lastOutAt <= now ? 'goneHome' : 'atWork');
  }
  if (day.status === 'on_leave') return is('onLeave');
  if (day.status === 'holiday' || day.status === 'weekly_off') return is('dayOff');
  if (from === null) return is('noShift');
  return is(from > now ? 'startsLater' : 'notIn');
}

/**
 * A company's people today (`hr.attendance.read` for the company): how many are at work, gone home,
 * on leave, off, due later and without a shift, and who has not come in though their shift has
 * begun. A day is judged by the attendance's one rule (`classifyAttendanceDay`, through
 * `loadAttendanceDays`); why a person is on leave is never read.
 */
export async function homePeople(
  ctx: HomeCtx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<HomePeopleDto> {
  const page = waitingPage(rawInput, 'home.people_not_in');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'hr.attendance.read', 'entity');
  const today = homeToday(now).day;
  const yesterday = addDays(today, -1);
  const people = await roster(ctx, entityId, today);
  const shifts = await attendanceShifts(
    ctx.tx,
    people.flatMap((p) => p.shift_id ?? []),
  );
  const { days, checkIns } = await loadAttendanceDays(
    ctx.tx,
    people.map((p) => ({
      id: p.id,
      entityId,
      shiftId: p.shift_id,
      joinedOn: p.joined_on,
      leftOn: p.left_on,
    })),
    yesterday,
    today,
    // Judged as closed, so leave and days off show for a person with nothing recorded.
    istMidnight(addDays(today, 3)),
  );
  const count: Record<Whereabouts, number> = {
    atWork: 0,
    goneHome: 0,
    onLeave: 0,
    dayOff: 0,
    noShift: 0,
    startsLater: 0,
    notIn: 0,
  };
  const missing: { id: string; at: Date; name: string }[] = [];
  for (const p of people) {
    const shift = p.shift_id === null ? null : (shifts.get(p.shift_id) ?? null);
    const [before, own] = days.get(p.id) ?? [];
    if (before === undefined || own === undefined) {
      throw new DomainError('internal', 'a person on the roster has no day');
    }
    const { where, from } = whereabouts(
      { yesterday: before, today: own, checkIns, shift, joinedOn: p.joined_on },
      now,
    );
    count[where] += 1;
    if (where === 'notIn' && from !== null) missing.push({ id: p.id, at: from, name: p.name });
  }
  const { notIn, ...counts } = count;
  const set = readList(missing, page);
  return HomePeopleDto.parse({
    entityId,
    day: today,
    total: people.length,
    ...counts,
    notIn: {
      ...waitingParts('people_not_in', entityId, set, (r) => ({ name: r.name })),
      count: notIn,
    },
  });
}
