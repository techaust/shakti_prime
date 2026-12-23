import { HomePeopleDto } from '@shakti/contracts';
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

/**
 * Where a person is at `now`, from the day as it would close with nothing more recorded: their last
 * check-in or check-out decides first, one still under review included and a rejected one not; then
 * the day's own status says leave and days off; then the shift says whether they are due yet.
 */
function whereabouts(
  day: AttendanceDay,
  checkIns: ReadonlyMap<string, AttendanceCheckIn>,
  shift: AttendanceShift | null,
  now: Date,
): Whereabouts {
  const last = day.checkInIds
    .flatMap((id) => checkIns.get(id) ?? [])
    .filter((c) => c.review !== 'rejected' && c.occurredAt <= now)
    .at(-1);
  if (last !== undefined) {
    return last.type === 'office_in' || last.type === 'site_in' ? 'atWork' : 'goneHome';
  }
  if (day.firstInAt !== null && day.firstInAt <= now) {
    return day.lastOutAt !== null && day.lastOutAt <= now ? 'goneHome' : 'atWork';
  }
  if (day.status === 'on_leave') return 'onLeave';
  if (day.status === 'holiday' || day.status === 'weekly_off') return 'dayOff';
  if (shift === null) return 'noShift';
  return shiftStart(day.date, shift) > now ? 'startsLater' : 'notIn';
}

/**
 * A company's people today (`hr.attendance.read` for the company): how many are at work, gone home,
 * on leave, off, due later and without a shift, and who has not come in though their shift has
 * begun. A day is judged by the attendance's one rule (`classifyAttendanceDay`, through
 * `loadAttendanceDays`); why a person is on leave is never read. A person on a night shift that
 * began yesterday is judged by that night until it ends.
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
    if (own === undefined) continue;
    const lastNight =
      shift !== null && overnight(shift) && before !== undefined && now < before.window.end;
    const day = lastNight && p.joined_on <= yesterday ? before : own;
    const where = whereabouts(day, checkIns, shift, now);
    count[where] += 1;
    if (where === 'notIn' && shift !== null) {
      missing.push({ id: p.id, at: shiftStart(day.date, shift), name: p.name });
    }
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
