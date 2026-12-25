import {
  newId,
  type AttendanceDecisionDto,
  type AttendanceToDecideDto,
  type AttendanceToDecidePageDto,
  type Principal,
  type RoleKey,
  type TeamAttendanceDayDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { reviewCheckIns } from '../../src/commands/hr/check-in-reviews';
import { approveRegularisation, rejectRegularisation } from '../../src/commands/hr/regularisations';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import {
  readAttendanceDayCounts,
  readMyAttendanceMonth,
  readTeamAttendanceDay,
} from '../../src/queries/hr/attendance';
import {
  listAttendanceToDecide,
  readAttendanceDecision,
} from '../../src/queries/hr/attendance-to-decide';
import { WORKSHOP_DEFAULTS } from '../../src/workshop-defaults';

/**
 * Attendance › To decide and a company's day in numbers (docs/runs/phase7/vs-people.md points 15 and
 * 16, reads 13 and 14): one queue of check-ins and corrections that misses and repeats none over its
 * pages, given only to who may decide each row and never with their own; the photo for HR and the
 * Executive alone; the counts equal to the rows. Company 2's people of this file, in November
 * 2026; every name and place is a synthetic test value.
 */

const E = 2;
const OTHER = 1;
const TAG = testTag(8);
const SHA = 'c'.repeat(64);
const NOW = new Date('2026-12-10T06:30:00Z');

interface Person {
  principal: Principal;
  employeeId: string;
  name: string;
}

let shift: string;
let office: string;
let hr: Person;
let exec: Person;
let gm: Person;
let lead: Person;
let other: Person;
let member: Person;
let second: Person;
let stranger: Person;

async function person(
  role: RoleKey,
  label: string,
  manager: string | null = null,
): Promise<Person> {
  const name = `To decide ${TAG} ${label}`;
  const user = await createTestUser([{ entityId: E, roleKey: role }], { name });
  const employeeId = newId();
  await asMigrator(
    (m) => m`insert into employees (id, entity_id, user_id, name, joined_on, manager_id, shift_id,
                                    created_by)
             values (${employeeId}, ${E}, ${user.id}, ${name}, '2026-01-01', ${manager}, ${shift},
                     ${user.id})`,
  );
  return { principal: await createTestPrincipal(role, [E], { id: user.id }), employeeId, name };
}

interface Fix {
  placed?: boolean;
  office?: boolean;
  distance?: number | null;
  accuracy?: number;
  within?: boolean;
  needsReview?: boolean;
  /** When the server recorded it; at its own time unless given. */
  recordedAt?: string;
}

/** A check-in at an instant in India, to the microsecond; under review unless said. */
async function checkIn(who: Person, at: string, fix: Fix = {}, type = 'office_in') {
  const [event, selfie] = [newId(), newId()];
  const placed = fix.placed ?? true;
  const distance = placed ? (fix.distance === undefined ? 900 : fix.distance) : null;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                  sha256, status, created_by)
               values (${selfie}, ${E}, 'attendance_selfie', 'test', ${`decide/${selfie}`},
                       'photo.jpg', 'image/jpeg', 1, ${SHA}, 'ready', ${who.principal.id})`;
      await tx`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat,
                 lng, accuracy_m, attendance_site_id, distance_m, within_geofence, needs_review,
                 selfie_file_id, created_by, created_at)
               values (${event}, ${E}, ${who.employeeId}, ${type}, ${`${at}+05:30`}::text::timestamptz,
                       ${placed ? 28.0229 : null}, ${placed ? 73.3119 : null},
                       ${placed ? (fix.accuracy ?? 10) : null},
                       ${placed && distance !== null ? office : null}, ${distance},
                       ${fix.within ?? false}, ${fix.needsReview ?? true}, ${selfie},
                       ${who.principal.id}, ${`${fix.recordedAt ?? at}+05:30`}::text::timestamptz)`;
    }),
  );
  return { event, selfie };
}

async function correction(
  who: Person,
  onDate: string,
  options: { by?: Person; checkIn?: string | null; checkOut?: string | null } = {},
): Promise<string> {
  const id = newId();
  const at = (time: string | null | undefined, absent: string | null) => {
    const t = time === undefined ? absent : time;
    return t === null ? null : `${onDate}T${t}:00+05:30`;
  };
  await asMigrator(
    (m) => m`insert into regularisations (id, entity_id, employee_id, on_date, check_in_at,
                                          check_out_at, reason, requested_by)
             values (${id}, ${E}, ${who.employeeId}, ${onDate}, ${at(options.checkIn, '09:30')},
                     ${at(options.checkOut, null)}, 'Phone was at home',
                     ${(options.by ?? who).principal.id})`,
  );
  return id;
}

const run = (
  who: Principal,
  command: AnyCommand,
  input: unknown,
  now: Date = NOW,
): Promise<unknown> =>
  asPrincipal(who, (context) => runCommand(command, { context, audit, outbox, now }, input));

const page = (
  who: Principal,
  cursor: string | null = null,
  limit?: number,
): Promise<AttendanceToDecidePageDto> =>
  asPrincipal(who, (ctx) =>
    listAttendanceToDecide(ctx, {
      entityId: E,
      ...(cursor === null ? {} : { cursor }),
      ...(limit === undefined ? {} : { limit }),
    }),
  );

/** Every page to the end, `between` run after the page of that number. */
async function pages(
  who: Principal,
  limit?: number,
  between: (after: number) => Promise<void> = () => Promise.resolve(),
): Promise<AttendanceToDecideDto[]> {
  const all: AttendanceToDecideDto[] = [];
  let cursor: string | null = null;
  for (let i = 1; i <= 400; i += 1) {
    const got: AttendanceToDecidePageDto = await page(who, cursor, limit);
    all.push(...got.rows);
    if (got.nextCursor === null) return all;
    cursor = got.nextCursor;
    await between(i);
  }
  throw new Error('the pages did not end');
}

const decision = (
  who: Principal,
  kind: 'check_in' | 'correction',
  id: string,
  entityId = E,
): Promise<AttendanceDecisionDto> =>
  asPrincipal(who, (ctx) => readAttendanceDecision(ctx, { entityId, kind, id }, NOW));

const refusal = (p: Promise<unknown>) =>
  p.then(
    () => ({ code: 'answered' }),
    (e: unknown) => {
      const err = e as { code?: string; details?: { reason?: unknown } };
      return { code: err.code, reason: err.details?.reason };
    },
  );

const ids = (rows: readonly { id: string }[]) => rows.map((r) => r.id);

const byName = {} as Record<
  'outside' | 'imprecise' | 'clock' | 'noPlace' | 'noOffice',
  { event: string; selfie: string }
>;
let strangers: { event: string; selfie: string };
let leadsOwn: { event: string; selfie: string };
let hrsOwn: { event: string; selfie: string };
let memberFix: string;
let leadFix: string;
let askedByLead: string;
let askedByHr: string;
/** The team lead's queue in its order: equal times by id, then the day's corrections. */
let queue: string[];

beforeAll(async () => {
  shift = newId();
  office = newId();
  const owner = await createTestUser([{ entityId: E, roleKey: 'hr_admin' }]);
  await asMigrator(async (m) => {
    await m`insert into shifts (id, entity_id, name, start_time, end_time, lunch_min, grace_min,
                                weekly_off_days, created_by)
            values (${shift}, ${E}, ${`Decide day ${TAG}`}, '09:30', '18:00', 30, 10, '{7}',
                    ${owner.id})`;
    await m`insert into attendance_sites (id, entity_id, name, kind, lat, lng, radius_m, created_by,
                                          archived_at)
            values (${office}, ${E}, ${`Decide office ${TAG}`}, 'office', 28.0229, 73.3119, 150,
                    ${owner.id}, now())`;
  });
  hr = await person('hr_admin', 'hr');
  exec = await person('executive', 'exec');
  gm = await person('general_manager', 'gm');
  lead = await person('sales_team_lead', 'lead');
  other = await person('sales_team_lead', 'other lead');
  member = await person('tele_caller_cc', 'member', lead.employeeId);
  second = await person('tele_caller_lc', 'second', lead.employeeId);
  stranger = await person('tele_caller_lc', 'stranger', other.employeeId);

  // Monday 2 November 2026: one of each cause.
  byName.outside = await checkIn(member, '2026-11-02 09:20:00');
  byName.imprecise = await checkIn(member, '2026-11-02 09:21:00', {
    distance: 20,
    accuracy: 400,
    within: true,
  });
  byName.clock = await checkIn(member, '2026-11-02 09:40:00', {
    distance: 20,
    within: true,
    recordedAt: '2026-11-02 09:30:00',
  });
  byName.noPlace = await checkIn(member, '2026-11-02 09:41:00', { placed: false });
  byName.noOffice = await checkIn(member, '2026-11-02 09:42:00', { distance: null });
  memberFix = await correction(member, '2026-11-02', { checkOut: '18:00' });
  // Tuesday: five at one instant, two a microsecond apart, and two corrections of the day.
  const same: string[] = [];
  for (const who of [member, second, member, second, member]) {
    same.push((await checkIn(who, '2026-11-03 09:30:00.123456')).event);
  }
  const later = (await checkIn(second, '2026-11-03 09:30:00.123458')).event;
  const between = (await checkIn(second, '2026-11-03 09:30:00.123457')).event;
  const fixes = [await correction(member, '2026-11-03'), await correction(second, '2026-11-03')];
  // Just before and after midnight in India, which is still Tuesday in UTC.
  const lateTuesday = (await checkIn(member, '2026-11-03 23:59:59.999999')).event;
  const wednesday = (await checkIn(member, '2026-11-04 00:00:00')).event;
  askedByHr = await correction(second, '2026-11-04', { by: hr });

  strangers = await checkIn(stranger, '2026-11-02 09:20:00');
  leadsOwn = await checkIn(lead, '2026-11-02 09:20:00');
  hrsOwn = await checkIn(hr, '2026-11-02 09:20:00');
  leadFix = await correction(lead, '2026-11-05');
  askedByLead = await correction(member, '2026-11-05', { by: lead });
  // Not for a decision: within the radius, and already decided.
  await checkIn(member, '2026-11-05 09:30:00', { distance: 5, within: true, needsReview: false });
  const decided = await checkIn(member, '2026-11-06 09:30:00');
  await run(hr.principal, reviewCheckIns, {
    eventIds: [decided.event],
    decision: 'accepted',
  });

  queue = [
    byName.outside.event,
    byName.imprecise.event,
    byName.clock.event,
    byName.noPlace.event,
    byName.noOffice.event,
    memberFix,
    ...[...same].sort(),
    between,
    later,
    lateTuesday,
    ...[...fixes].sort(),
    wednesday,
    askedByHr,
  ];
});

afterAll(closeDb);

describe('listAttendanceToDecide', () => {
  it.each([1, 2, 3, 4, 7, 50])(
    'misses and repeats none, equal times too, %i to a page',
    async (limit) => {
      const rows = await pages(lead.principal, limit);
      expect(ids(rows)).toEqual(queue);
    },
  );

  it('counts the whole queue on every page', async () => {
    const rows = await pages(lead.principal);
    const counts = {
      checkIns: rows.filter((r) => r.kind === 'check_in').length,
      corrections: rows.filter((r) => r.kind === 'correction').length,
    };
    const first = await page(lead.principal, null, 2);
    expect(first.counts).toEqual(counts);
    expect((await page(lead.principal, first.nextCursor, 2)).counts).toEqual(counts);
  });

  it('says why each check-in waits, and gives no photo', async () => {
    const rows = await pages(lead.principal);
    const cause = (id: string) => {
      const row = rows.find((r) => r.id === id);
      return row?.kind === 'check_in' ? row.cause : undefined;
    };
    expect(cause(byName.outside.event)).toBe('outside');
    expect(cause(byName.imprecise.event)).toBe('imprecise');
    expect(cause(byName.clock.event)).toBe('clock_ahead');
    expect(cause(byName.noPlace.event)).toBe('no_place');
    expect(cause(byName.noOffice.event)).toBe('nothing_to_measure');
    for (const p of [lead, hr, exec]) {
      const text = JSON.stringify(await pages(p.principal));
      expect(text).toContain(byName.outside.event);
      expect(text).not.toContain(byName.outside.selfie);
    }
  });

  it('gives HR and the Executive everyone’s but their own; nobody a correction they asked for', async () => {
    const mine = [...queue, strangers.event, leadsOwn.event, hrsOwn.event, leadFix, askedByLead];
    const seen = async (p: Person) =>
      ids(await pages(p.principal, 100)).filter((id) => mine.includes(id));
    const without = (...gone: string[]) => mine.filter((id) => !gone.includes(id)).sort();
    expect((await seen(hr)).sort()).toEqual(without(hrsOwn.event, askedByHr));
    expect((await seen(exec)).sort()).toEqual(without());
    expect(await seen(other)).toEqual([strangers.event]);
    // The GM reads the whole company and manages nobody here.
    expect(await seen(gm)).toEqual([]);
    expect((await page(gm.principal)).counts).toEqual({ checkIns: 0, corrections: 0 });
  });

  it('is refused to whoever decides for nobody, and in another company', async () => {
    expect(await refusal(page(member.principal))).toMatchObject({ code: 'forbidden' });
    expect(
      await refusal(
        asPrincipal(hr.principal, (ctx) => listAttendanceToDecide(ctx, { entityId: OTHER })),
      ),
    ).toEqual({ code: 'forbidden', reason: 'config_company_scope' });
  });
});

describe('readAttendanceDecision', () => {
  it('shows a check-in with what is allowed, and the photo to HR and the Executive alone', async () => {
    for (const p of [hr, exec]) {
      expect(await decision(p.principal, 'check_in', byName.outside.event)).toMatchObject({
        kind: 'check_in',
        employeeName: member.name,
        day: '2026-11-02',
        cause: 'outside',
        placeName: `Decide office ${TAG}`,
        distanceM: 900,
        allowedM: 150,
        accuracyM: 10,
        selfieFileId: byName.outside.selfie,
      });
    }
    const leads = await decision(lead.principal, 'check_in', byName.outside.event);
    expect(leads).toMatchObject({ distanceM: 900, allowedM: 150 });
    expect(Object.keys(leads)).not.toContain('selfieFileId');
    // Nothing was measured, so nothing is said to be allowed.
    expect(await decision(lead.principal, 'check_in', byName.noPlace.event)).toMatchObject({
      distanceM: null,
      allowedM: null,
      accuracyM: null,
    });
  });

  it('measures a visit against the distance allowed at every site', async () => {
    const [event, selfie] = [newId(), newId()];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        // The project, its site and the photo are not what is read here, so none exists.
        await tx`set local session_replication_role = replica`;
        await tx`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat,
                   lng, accuracy_m, project_id, customer_site_id, distance_m, within_geofence,
                   needs_review, selfie_file_id, created_by, created_at)
                 values (${event}, ${E}, ${stranger.employeeId}, 'site_in',
                         '2026-11-12T09:30:00+05:30', 28.0229, 73.3119, 10, ${newId()}, ${newId()},
                         900, false, true, ${selfie}, ${stranger.principal.id},
                         '2026-11-12T09:30:00+05:30')`;
      }),
    );
    expect(await decision(other.principal, 'check_in', event)).toMatchObject({
      atSite: true,
      placeName: null,
      cause: 'outside',
      distanceM: 900,
      allowedM: WORKSHOP_DEFAULTS.attendance.geofenceMetres,
    });
  });

  it('shows a correction with the day as it is and as the decision then makes it', async () => {
    const asked = await correction(second, '2026-11-09', { checkIn: '09:50', checkOut: '18:00' });
    const shown = await decision(lead.principal, 'correction', asked);
    if (shown.kind !== 'correction') throw new Error('not a correction');
    expect(shown.reason).toBe('Phone was at home');
    expect(shown.before).toMatchObject({ status: 'absent', firstInAt: null, minutesWorked: null });
    expect(shown.after).toMatchObject({
      status: 'late',
      firstInAt: '2026-11-09T04:20:00.000Z',
      lastOutAt: '2026-11-09T12:30:00.000Z',
    });
    await run(lead.principal, approveRegularisation, { id: asked });
    const month = await asPrincipal(second.principal, (ctx) =>
      readMyAttendanceMonth(ctx, { month: '2026-11' }, NOW),
    );
    expect(month.days.find((d) => d.date === '2026-11-09')).toMatchObject({
      status: shown.after.status,
      marks: shown.after.marks,
      firstInAt: shown.after.firstInAt,
      lastOutAt: shown.after.lastOutAt,
      minutesWorked: shown.after.minutesWorked,
    });
    expect(await refusal(decision(lead.principal, 'correction', asked))).toEqual({
      code: 'conflict',
      reason: 'regularisation_transition_not_allowed',
    });
  });

  it.each([
    ['the check-in, then the check-out', '2026-11-16', { checkOut: null }, { checkIn: null }],
    ['the check-out, then the check-in', '2026-11-17', { checkIn: null }, { checkOut: null }],
  ])('builds one correction on another: %s', async (_name, date, first, next) => {
    const [cameIn, left] = [`${date}T04:00:00.000Z`, `${date}T12:30:00.000Z`];
    const ask = (which: { checkIn?: null; checkOut?: null }) =>
      correction(second, date, { checkIn: '09:30', checkOut: '18:00', ...which });
    const read = async (id: string) => {
      const shown = await decision(lead.principal, 'correction', id);
      if (shown.kind !== 'correction') throw new Error('not a correction');
      const row = (await pages(lead.principal)).find((r) => r.id === id);
      // The row of the queue and the page say the same of what was accepted before.
      expect(row).toMatchObject({ accepted: shown.accepted });
      return shown;
    };
    const mine = async () =>
      (
        await asPrincipal(second.principal, (ctx) =>
          readMyAttendanceMonth(ctx, { month: '2026-11' }, NOW),
        )
      ).days.find((d) => d.date === date);

    // One waiting, then refused, leaves nothing behind.
    const refused = await ask(first);
    expect(await read(refused)).toMatchObject({ accepted: null });
    expect(await mine()).toMatchObject({ status: 'absent', firstInAt: null, lastOutAt: null });
    await run(lead.principal, rejectRegularisation, { id: refused, note: 'Ask again' });

    const accepted = await ask(first);
    expect(await read(accepted)).toMatchObject({ accepted: null });
    await run(lead.principal, approveRegularisation, { id: accepted }, new Date(NOW.getTime() - 2));

    // The second one waits: the first stands, and its decider reads the day whole.
    const onTop = await ask(next);
    const shown = await read(onTop);
    const before = {
      checkInAt: 'checkOut' in first ? cameIn : null,
      checkOutAt: 'checkOut' in first ? null : left,
    };
    expect(shown.accepted).toEqual(before);
    expect(shown.before).toMatchObject({
      status: before.checkInAt === null ? 'absent' : 'half_day',
      firstInAt: before.checkInAt,
      lastOutAt: before.checkOutAt,
    });
    expect(shown.after).toMatchObject({
      status: 'present',
      firstInAt: cameIn,
      lastOutAt: left,
      minutesWorked: 510,
    });
    expect(await mine()).toMatchObject({ firstInAt: before.checkInAt });
    await run(lead.principal, approveRegularisation, { id: onTop }, new Date(NOW.getTime() - 1));
    expect(await mine()).toMatchObject({ status: 'present', firstInAt: cameIn, lastOutAt: left });

    // A time given again: what stands is named, and only it is replaced.
    const again = await correction(second, date, { checkIn: '10:30', checkOut: null });
    const third = await read(again);
    expect(third.accepted).toEqual({ checkInAt: cameIn, checkOutAt: left });
    expect(third.after).toMatchObject({ status: 'late', lastOutAt: left });
    await run(lead.principal, rejectRegularisation, { id: again, note: 'It was 9:30' });
    expect(await mine()).toMatchObject({ status: 'present', firstInAt: cameIn, lastOutAt: left });
  });

  it('is there only for who may decide it, never the person themselves', async () => {
    const gone = { code: 'not_found', reason: 'check_in_missing' };
    expect(await refusal(decision(lead.principal, 'check_in', strangers.event))).toEqual(gone);
    expect(await refusal(decision(gm.principal, 'check_in', strangers.event))).toEqual(gone);
    expect(await refusal(decision(lead.principal, 'check_in', leadsOwn.event))).toEqual(gone);
    expect(await refusal(decision(hr.principal, 'check_in', hrsOwn.event))).toEqual(gone);
    expect(await refusal(decision(hr.principal, 'check_in', newId()))).toEqual(gone);
    for (const [p, id] of [
      [lead, leadFix],
      [lead, askedByLead],
      [hr, askedByHr],
    ] as const) {
      expect(await refusal(decision(p.principal, 'correction', id))).toEqual({
        code: 'not_found',
        reason: 'regularisation_missing',
      });
    }
    // A check-in that needs no decision is not a decision; nor is one asked for as the other kind.
    expect(await refusal(decision(hr.principal, 'correction', byName.outside.event))).toMatchObject(
      { code: 'not_found' },
    );
    expect(
      await refusal(decision(hr.principal, 'check_in', byName.outside.event, OTHER)),
    ).toMatchObject({ code: 'forbidden' });
    expect(
      await refusal(decision(member.principal, 'check_in', byName.outside.event)),
    ).toMatchObject({ code: 'forbidden' });
  });

  it('agrees with the commands: what the queue leaves out, they refuse', async () => {
    const review = (p: Person, id: string) =>
      refusal(run(p.principal, reviewCheckIns, { eventIds: [id], decision: 'accepted' }));
    expect((await review(lead, strangers.event)).code).not.toBe('answered');
    expect((await review(lead, leadsOwn.event)).code).not.toBe('answered');
    expect((await review(gm, strangers.event)).code).not.toBe('answered');
    expect((await review(hr, hrsOwn.event)).code).not.toBe('answered');
    expect(
      (await refusal(run(lead.principal, approveRegularisation, { id: askedByLead }))).code,
    ).not.toBe('answered');
  });
});

describe('readAttendanceDayCounts', () => {
  /** Each person's place on a day from the rows, page after page. */
  async function fromRows(p: Person, date: string) {
    const by: Record<string, number> = {};
    let cursor: string | null = null;
    for (let i = 0; i < 400; i += 1) {
      const at: string | null = cursor;
      const day: TeamAttendanceDayDto = await asPrincipal(p.principal, (ctx) =>
        readTeamAttendanceDay(ctx, { entityId: E, date, cursor: at }, NOW),
      );
      for (const r of day.rows) if (r.presence !== null) by[r.presence] = (by[r.presence] ?? 0) + 1;
      cursor = day.nextCursor;
      if (cursor === null) return by;
    }
    throw new Error('the pages did not end');
  }

  it('counts what the rows show, for the team and for the company', async () => {
    await checkIn(member, '2026-11-10 09:30:00', { distance: 5, within: true, needsReview: false });
    await checkIn(second, '2026-11-10 10:30:00', { distance: 5, within: true, needsReview: false });
    await checkIn(lead, '2026-11-10 09:30:00');
    for (const [p, date] of [
      [lead, '2026-11-10'],
      [lead, '2026-11-08'],
      [hr, '2026-11-10'],
      [gm, '2026-11-10'],
    ] as const) {
      const counts = await asPrincipal(p.principal, (ctx) =>
        readAttendanceDayCounts(ctx, { entityId: E, date }, NOW),
      );
      const rows = await fromRows(p, date);
      expect(
        Object.fromEntries(Object.entries(counts.byPresence).filter(([, n]) => n > 0)),
      ).toEqual(rows);
      expect(Object.values(counts.byPresence).reduce((a, b) => a + b, 0)).toBe(counts.people);
    }
    const team = await asPrincipal(lead.principal, (ctx) =>
      readAttendanceDayCounts(ctx, { entityId: E, date: '2026-11-10' }, NOW),
    );
    expect(team).toEqual({
      date: '2026-11-10',
      people: 3,
      byPresence: {
        in: 1,
        late: 1,
        waiting: 1,
        away: 0,
        day_off: 0,
        later: 0,
        no_shift: 0,
        not_in: 0,
      },
    });
    const sunday = await asPrincipal(lead.principal, (ctx) =>
      readAttendanceDayCounts(ctx, { entityId: E, date: '2026-11-08' }, NOW),
    );
    expect(sunday.byPresence.day_off).toBe(3);
  });

  it('counts on the day itself only who should be here by now as not in yet', async () => {
    const day = async (p: Person, at: string) => {
      const now = new Date(`${at}:00+05:30`);
      const date = at.slice(0, 10);
      const input = { entityId: E, date };
      const { byPresence, people } = await asPrincipal(p.principal, (ctx) =>
        readAttendanceDayCounts(ctx, input, now),
      );
      const { rows } = await asPrincipal(p.principal, (ctx) =>
        readTeamAttendanceDay(ctx, input, now),
      );
      return {
        people,
        counts: Object.fromEntries(Object.entries(byPresence).filter(([, n]) => n > 0)),
        of: (who: Person) => rows.find((r) => r.employeeId === who.employeeId)?.presence,
      };
    };
    // One of three is on approved leave on Thursday 19 November.
    const leaveType = newId();
    await asMigrator(async (m) => {
      await m`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid,
                                       created_by)
              values (${leaveType}, ${E}, ${`Decide leave ${TAG}`}, 12, false, true,
                      ${hr.principal.id})`;
      await m`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date,
                                          to_date, days, state, requested_by, decided_by, decided_at)
              values (${newId()}, ${E}, ${second.employeeId}, ${leaveType}, '2026-11-19',
                      '2026-11-20', 2, 'approved', ${second.principal.id}, ${hr.principal.id},
                      '2026-11-01T10:00:00+05:30')`;
    });
    const noon = await day(lead, '2026-11-19T12:00');
    expect(noon).toMatchObject({ people: 3, counts: { away: 1, not_in: 2 } });
    expect(noon.of(second)).toBe('away');
    expect(noon.of(member)).toBe('not_in');
    // Before the shift begins nobody is missing yet.
    expect((await day(lead, '2026-11-19T08:00')).counts).toEqual({ away: 1, later: 2 });
    // The whole team is off on Sunday, whoever comes in all the same.
    expect((await day(lead, '2026-11-22T12:00')).counts).toEqual({ day_off: 3 });
    await checkIn(member, '2026-11-22 10:00:00', { distance: 5, within: true, needsReview: false });
    expect((await day(lead, '2026-11-22T12:00')).counts).toEqual({ in: 1, day_off: 2 });
    // A check-in that waits is said on a day off as on any other day.
    await checkIn(second, '2026-11-22 10:00:00');
    const sunday = await day(lead, '2026-11-22T12:00');
    expect(sunday.counts).toEqual({ in: 1, waiting: 1, day_off: 1 });
    expect(sunday.of(second)).toBe('waiting');
    // Nobody can say when a person with no shift should have come.
    const setShift = (id: string | null) =>
      asMigrator((m) => m`update employees set shift_id = ${id} where id = ${member.employeeId}`);
    await setShift(null);
    expect((await day(lead, '2026-11-19T12:00')).counts).toEqual({
      away: 1,
      no_shift: 1,
      not_in: 1,
    });
    await setShift(shift);
  });

  it('is refused to whoever reads nobody’s attendance, and in another company', async () => {
    const read = (p: Person, entityId: number) =>
      refusal(
        asPrincipal(p.principal, (ctx) =>
          readAttendanceDayCounts(ctx, { entityId, date: '2026-11-10' }, NOW),
        ),
      );
    expect(await read(member, E)).toMatchObject({ code: 'forbidden' });
    expect(await read(hr, OTHER)).toEqual({ code: 'forbidden', reason: 'config_company_scope' });
  });
});

// Last: it decides rows the tests above count on.
describe('the queue while others decide', () => {
  it('shows each row still waiting once when rows are decided between two pages', async () => {
    const [first, seen, , , , , ahead] = queue;
    if (first === undefined || seen === undefined || ahead === undefined) throw new Error('queue');
    const rows = await pages(lead.principal, 3, async (after) => {
      if (after !== 1) return;
      // One shown on the page before, its last row, and one of the page to come.
      const last = queue[2];
      if (last === undefined) throw new Error('queue');
      await run(hr.principal, reviewCheckIns, {
        eventIds: [seen, last, ahead],
        decision: 'accepted',
      });
    });
    const left = ids(rows).filter((id) => queue.includes(id));
    expect(left).toEqual(queue.filter((id) => id !== ahead));
    const again = ids(await pages(lead.principal)).filter((id) => queue.includes(id));
    expect(again).toEqual(queue.filter((id) => ![seen, queue[2], ahead].includes(id)));
  });
});
