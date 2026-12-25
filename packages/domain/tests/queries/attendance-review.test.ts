import {
  newId,
  type CheckInToReviewDto,
  type Principal,
  type RegularisationRowDto,
  type RoleKey,
  type TeamAttendanceDayRowDto,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LEAVE_DAYS_BLOCK } from '../../src/hr/attendance-load';
import {
  attendanceMonthTotals,
  listAttendanceSites,
  listCheckInsToReview,
  listRegularisations,
  readMyAttendanceMonth,
  readTeamAttendanceDay,
  readTeamAttendanceMonth,
} from '../../src/queries/hr/attendance';

afterAll(closeDb);

// HR2 (docs/03-roadmap-appendix/phase5.md §7.4): the reads of My attendance and Team attendance,
// each under the viewer's own grants. A person reads their own month; a team lead their team,
// their own row marked and undecidable; the GM and the Project Manager the company, deciding only
// for their team; the selfie only for HR. The people, shift and days are this file's own, in
// company 2; the days are in October 2020, Monday 5th to Sunday 11th, years before any holiday the
// journeys' seed puts in company 2 (a few months back from the day it runs) or another suite makes.

const E = 2;
const OTHER = 1;
const SHA = 'b'.repeat(64);
const NOW = new Date('2020-12-02T06:30:00Z');

interface Person {
  principal: Principal;
  employeeId: string;
  name: string;
}

let shift: string;
let hr: Person;
let gm: Person;
let pm: Person;
let report: Person;
let lead: Person;
let asker: Person;
let stranger: Person;
const tag = newId().slice(-6);

async function person(role: RoleKey, label: string, manager: string | null = null) {
  const name = `hr2q ${tag} ${label}`;
  const user = await createTestUser([{ entityId: E, roleKey: role }], { name });
  const employeeId = newId();
  await asMigrator(
    (m) => m`insert into employees (id, entity_id, user_id, name, phone, joined_on, manager_id,
                                    shift_id, created_by)
             values (${employeeId}, ${E}, ${user.id}, ${name}, '+919800000002', '2020-01-01',
                     ${manager}, ${shift}, ${user.id})`,
  );
  return { principal: await createTestPrincipal(role, [E], { id: user.id }), employeeId, name };
}

async function checkIn(
  who: Person,
  at: string,
  type = 'office_in',
  needsReview = false,
  unplaced = false,
) {
  const [event, selfie] = [newId(), newId()];
  const [lat, lng, accuracy, distance] = unplaced
    ? [null, null, null, null]
    : [28.0229, 73.3119, 10, needsReview ? 900 : 5];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                  sha256, status, created_by)
               values (${selfie}, ${E}, 'attendance_selfie', 'test', ${`hr2q/${selfie}`},
                       'photo.jpg', 'image/jpeg', 1, ${SHA}, 'ready', ${who.principal.id})`;
      await tx`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat,
                 lng, accuracy_m, distance_m, within_geofence, needs_review, selfie_file_id,
                 created_by)
               values (${event}, ${E}, ${who.employeeId}, ${type}, ${`${at}+05:30`}, ${lat},
                       ${lng}, ${accuracy}, ${distance}, ${!needsReview}, ${needsReview},
                       ${selfie}, ${who.principal.id})`;
    }),
  );
  return { event, selfie };
}

async function regularisation(who: Person, onDate: string): Promise<string> {
  const id = newId();
  await asMigrator(
    (m) => m`insert into regularisations (id, entity_id, employee_id, on_date, check_in_at, reason,
                                          requested_by)
             values (${id}, ${E}, ${who.employeeId}, ${onDate},
                     ${`${onDate}T09:30:00+05:30`}, 'hr2q forgot', ${who.principal.id})`,
  );
  return id;
}

function read<T>(p: Principal, fn: (ctx: RequestContext) => Promise<T>): Promise<T> {
  return asPrincipal(p, fn);
}

/** Every page of a list, until the pages end. */
async function pages<R>(
  p: Principal,
  page: (
    ctx: RequestContext,
    cursor: string | null,
  ) => Promise<{ rows: R[]; nextCursor: string | null }>,
): Promise<R[]> {
  const all: R[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < 200; i += 1) {
    const at = cursor;
    const result: { rows: R[]; nextCursor: string | null } = await read(p, (ctx) => page(ctx, at));
    all.push(...result.rows);
    if (result.nextCursor === null) break;
    cursor = result.nextCursor;
  }
  return all;
}

let askerWaiting: { event: string; selfie: string };
let strangerWaiting: { event: string; selfie: string };
let leadWaiting: { event: string; selfie: string };
let reportWaiting: { event: string; selfie: string };
let askerFix: string;
let strangerFix: string;

beforeAll(async () => {
  shift = newId();
  const owner = await createTestUser([{ entityId: E, roleKey: 'hr_admin' }]);
  await asMigrator(
    (m) => m`insert into shifts (id, entity_id, name, start_time, end_time, lunch_min, grace_min,
                                 weekly_off_days, created_by)
             values (${shift}, ${E}, ${`hr2q day ${tag}`}, '09:30', '18:00', 30, 10, '{7}',
                     ${owner.id})`,
  );
  hr = await person('hr_admin', 'hr');
  gm = await person('general_manager', 'gm');
  pm = await person('project_manager', 'pm');
  report = await person('field_engineer', 'report', pm.employeeId);
  lead = await person('sales_team_lead', 'lead');
  asker = await person('tele_caller_cc', 'asker', lead.employeeId);
  stranger = await person('tele_caller_lc', 'stranger');
  // Monday: on time. Tuesday: late. Wednesday: nothing. Thursday: waiting for review.
  await checkIn(asker, '2020-10-05 09:35:00');
  await checkIn(asker, '2020-10-05 18:05:00', 'office_out');
  await checkIn(asker, '2020-10-06 10:00:00');
  await checkIn(asker, '2020-10-06 18:00:00', 'office_out');
  askerWaiting = await checkIn(asker, '2020-10-08 09:30:00', 'office_in', true);
  strangerWaiting = await checkIn(stranger, '2020-10-08 09:30:00', 'office_in', true);
  leadWaiting = await checkIn(lead, '2020-10-08 09:30:00', 'office_in', true);
  reportWaiting = await checkIn(report, '2020-10-08 09:30:00', 'office_in', true, true);
  askerFix = await regularisation(asker, '2020-10-07');
  strangerFix = await regularisation(stranger, '2020-10-07');
});

describe('readMyAttendanceMonth', () => {
  it('reads the caller’s own month day by day, with its totals', async () => {
    const month = await read(asker.principal, (ctx) =>
      readMyAttendanceMonth(ctx, { month: '2020-10' }, NOW),
    );
    expect(month.employeeId).toBe(asker.employeeId);
    expect(month.days).toHaveLength(31);
    const day = (date: string) => month.days.find((d) => d.date === date);
    expect(day('2020-10-05')).toMatchObject({ status: 'present', minutesWorked: 510 });
    expect(day('2020-10-06')).toMatchObject({ status: 'late', marks: ['late'] });
    expect(day('2020-10-07')).toMatchObject({
      status: 'absent',
      waitingRegularisationId: askerFix,
    });
    expect(day('2020-10-08')).toMatchObject({
      status: 'waiting_review',
      marks: ['outside_geofence'],
    });
    // The engineer's phone sent no place: the day says that, not that they were away.
    const unplaced = await read(report.principal, (ctx) =>
      readMyAttendanceMonth(ctx, { month: '2020-10' }, NOW),
    );
    expect(unplaced.days.find((d) => d.date === '2020-10-08')).toMatchObject({
      status: 'waiting_review',
      marks: ['no_place'],
    });
    expect(day('2020-10-11')?.status).toBe('weekly_off');
    expect(month.totals).toMatchObject({ late: 1, waitingReview: 1 });
    expect(month.totals?.present).toBeGreaterThanOrEqual(2);
    expect(month.workingDays).toBe(
      month.days.filter((d) => !['holiday', 'weekly_off', 'not_due'].includes(d.status)).length,
    );
  });

  it('counts a day as absent only when none of the person’s companies accounts for it', async () => {
    // On the staff of two companies: a check-in, leave, a check-in that waits and a day off in the
    // one are no absence in the other; Tuesday is one in both.
    const both = await person('tele_caller_cc', 'both');
    const [there, offSaturday, type] = [newId(), newId(), newId()];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into user_entity_roles (id, user_id, entity_id, role_id)
                 select app.uuid_v7(), user_id, ${OTHER}, role_id from user_entity_roles
                  where user_id = ${both.principal.id} and entity_id = ${E}`;
        await tx`insert into shifts (id, entity_id, name, start_time, end_time, lunch_min,
                                     grace_min, weekly_off_days, created_by)
                 values (${offSaturday}, ${OTHER}, ${`hr2q five ${tag}`}, '09:30', '18:00', 30, 10,
                         '{6,7}', ${hr.principal.id})`;
        await tx`insert into employees (id, entity_id, user_id, name, phone, joined_on, shift_id,
                                        created_by)
                 values (${there}, ${OTHER}, ${both.principal.id}, ${both.name}, '+919800000002',
                         '2020-10-05', ${offSaturday}, ${hr.principal.id})`;
        // By another name, so that this file's counts of its own people stay as they are.
        await tx`update employees set joined_on = '2020-10-05', name = ${`In two ${tag}`}
                  where id = ${both.employeeId}`;
        await tx`insert into leave_types (id, entity_id, name, days_per_year, carries_forward,
                   is_paid, created_by)
                 values (${type}, ${E}, ${`hr2q both ${tag}`}, 12, false, true,
                         ${hr.principal.id})`;
        await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date,
                   to_date, days, state, requested_by, decided_by, decided_at)
                 values (${newId()}, ${E}, ${both.employeeId}, ${type}, '2020-10-07',
                         '2020-10-07', 1, 'approved', ${both.principal.id}, ${hr.principal.id},
                         now())`;
      }),
    );
    await checkIn(both, '2020-10-05 09:30:00');
    await checkIn(both, '2020-10-05 18:00:00', 'office_out');
    await checkIn(both, '2020-10-08 09:30:00', 'office_in', true);
    await checkIn(both, '2020-10-09 09:30:00');
    await checkIn(both, '2020-10-09 18:00:00', 'office_out');
    const now = new Date('2020-10-12T00:30:00Z');
    const mine = async (employeeId: string, entityIds = [OTHER, E]) => {
      const month = await read({ ...both.principal, entityIds }, (ctx) =>
        readMyAttendanceMonth(ctx, { month: '2020-10', employeeId }, now),
      );
      const which = (elsewhere: boolean) =>
        month.days
          .filter((d) => d.status === 'absent' && d.elsewhere === elsewhere)
          .map((d) => d.date);
      return { absent: which(false), elsewhere: which(true), month };
    };
    const second = await mine(there);
    expect(second.absent).toEqual(['2020-10-06']);
    expect(second.elsewhere).toEqual(['2020-10-05', '2020-10-07', '2020-10-08', '2020-10-09']);
    expect(second.month).toMatchObject({ totals: { absent: 1 }, workingDays: 1, leaveDays: 0 });
    const first = await mine(both.employeeId);
    expect(first.absent).toEqual(['2020-10-06']);
    expect(first.elsewhere).toEqual(['2020-10-10']);
    expect(first.month).toMatchObject({ totals: { absent: 1, present: 2 }, workingDays: 5 });
    // The company's own month, which the sheet reads too, knows this company alone.
    const totals = await read(hr.principal, (ctx) =>
      attendanceMonthTotals(
        ctx.tx,
        [
          {
            id: both.employeeId,
            entityId: E,
            shiftId: shift,
            joinedOn: '2020-10-05',
            leftOn: null,
          },
        ],
        '2020-10',
        now,
      ),
    );
    expect(totals.get(both.employeeId)).toMatchObject({ absent: 2, present: 2, onLeave: 1 });
  });

  it('answers no record for someone not on the staff, and refuses another’s record', async () => {
    const outsider = await createTestPrincipal('tele_caller_cc', [E]);
    const none = await read(outsider, (ctx) =>
      readMyAttendanceMonth(ctx, { month: '2020-10' }, NOW),
    );
    expect(none).toMatchObject({ employeeId: null, days: [], totals: null, workingDays: null });
    await expect(
      read(lead.principal, (ctx) =>
        readMyAttendanceMonth(ctx, { month: '2020-10', employeeId: asker.employeeId }, NOW),
      ),
    ).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('Team attendance', () => {
  const ours = (rows: readonly TeamAttendanceDayRowDto[]) =>
    rows.filter((r) => r.name.startsWith(`hr2q ${tag} `));

  it('a team lead reads their team and their own row, marked as theirs', async () => {
    const day = await read(lead.principal, (ctx) =>
      readTeamAttendanceDay(ctx, { entityId: E, date: '2020-10-06' }, NOW),
    );
    expect(day.rows.map((r) => r.employeeId).sort()).toEqual(
      [lead.employeeId, asker.employeeId].sort(),
    );
    expect(day.rows.find((r) => r.employeeId === asker.employeeId)?.status).toBe('late');
    expect(day.rows.find((r) => r.employeeId === lead.employeeId)?.isSelf).toBe(true);
    const month = await read(lead.principal, (ctx) =>
      readTeamAttendanceMonth(ctx, { entityId: E, month: '2020-10' }, NOW),
    );
    expect(month.rows.find((r) => r.employeeId === asker.employeeId)?.totals).toMatchObject({
      late: 1,
      waitingReview: 1,
    });
  });

  it('says where the first check-in of the day was: the office, a visit’s site or nowhere', async () => {
    const office = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into attendance_sites (id, entity_id, name, kind, lat, lng, radius_m,
                                               created_by)
                 values (${office}, ${E}, ${`hr2q office ${tag}`}, 'office', 28.0229, 73.3119, 100,
                         ${hr.principal.id})`;
        // The project, its site and the photos are not what is read here, so none exists.
        await tx`set local session_replication_role = replica`;
        const event = (
          who: Person,
          type: string,
          at: string,
          site: string | null,
          visit: boolean,
        ) =>
          tx`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat, lng,
                 accuracy_m, attendance_site_id, project_id, customer_site_id, distance_m,
                 within_geofence, needs_review, selfie_file_id, created_by)
             values (${newId()}, ${E}, ${who.employeeId}, ${type}, ${`2020-10-09 ${at}+05:30`},
                     28.0229, 73.3119, 10, ${site}, ${visit ? newId() : null},
                     ${visit ? newId() : null}, 5, true, false, ${newId()}, ${who.principal.id})`;
        await event(asker, 'office_in', '09:30:00', office, false);
        await event(asker, 'site_in', '12:00:00', null, true);
        await event(report, 'site_in', '09:30:00', null, true);
      }),
    );
    const rows = await pages(gm.principal, (ctx, cursor) =>
      readTeamAttendanceDay(ctx, { entityId: E, date: '2020-10-09', cursor }, NOW),
    );
    const where = (who: Person) => rows.find((r) => r.employeeId === who.employeeId);
    expect(where(asker)).toMatchObject({ placeName: `hr2q office ${tag}`, atSite: false });
    expect(where(report)).toMatchObject({ placeName: null, atSite: true });
    expect(where(stranger)).toMatchObject({ placeName: null, atSite: false });
  });

  it('the GM and the Project Manager read the whole company, a page of 50 at a time', async () => {
    for (const p of [gm.principal, pm.principal]) {
      const rows = await pages(p, (ctx, cursor) =>
        readTeamAttendanceDay(ctx, { entityId: E, date: '2020-10-06', cursor }, NOW),
      );
      expect(ours(rows).length).toBe(7);
      expect(new Set(rows.map((r) => r.employeeId)).size).toBe(rows.length);
    }
  });

  it('a person outside the grant, and another company, read nothing', async () => {
    const day = await read(asker.principal, (ctx) =>
      readTeamAttendanceDay(ctx, { entityId: E, date: '2020-10-06' }, NOW),
    );
    expect(day.rows).toEqual([]);
    await expect(
      read(lead.principal, (ctx) =>
        readTeamAttendanceDay(ctx, { entityId: 1, date: '2020-10-06' }),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('listCheckInsToReview', () => {
  const find = (rows: readonly CheckInToReviewDto[], id: string) => rows.find((r) => r.id === id);

  it('a team lead sees their team’s, deciding the others’ and never their own, with no selfie', async () => {
    const { rows } = await read(lead.principal, (ctx) =>
      listCheckInsToReview(ctx, { entityId: E }),
    );
    expect(find(rows, askerWaiting.event)).toMatchObject({
      employeeName: asker.name,
      canDecide: true,
      selfieFileId: null,
      distanceM: 900,
    });
    expect(find(rows, leadWaiting.event)?.canDecide).toBe(false);
    expect(find(rows, strangerWaiting.event)).toBeUndefined();
  });

  it('the GM and the Project Manager see the company’s, deciding only for their team', async () => {
    for (const p of [gm.principal, pm.principal]) {
      const rows = await pages(p, (ctx, cursor) =>
        listCheckInsToReview(ctx, { entityId: E, cursor }),
      );
      expect(find(rows, strangerWaiting.event)).toMatchObject({
        canDecide: false,
        selfieFileId: null,
      });
      expect(find(rows, askerWaiting.event)?.canDecide).toBe(false);
    }
    // The Project Manager decides for the engineer he manages.
    const pmRows = await pages(pm.principal, (ctx, cursor) =>
      listCheckInsToReview(ctx, { entityId: E, cursor }),
    );
    // Sent with no place: it waits for the decision like any other, saying neither distance nor fix.
    expect(find(pmRows, reportWaiting.event)).toMatchObject({
      canDecide: true,
      placeName: null,
      distanceM: null,
      accuracyM: null,
    });
  });

  it('HR decides for anyone and alone sees the selfie', async () => {
    const rows = await pages(hr.principal, (ctx, cursor) =>
      listCheckInsToReview(ctx, { entityId: E, cursor }),
    );
    expect(find(rows, strangerWaiting.event)).toMatchObject({
      canDecide: true,
      selfieFileId: strangerWaiting.selfie,
    });
  });
});

describe('listRegularisations', () => {
  const find = (rows: readonly RegularisationRowDto[], id: string) => rows.find((r) => r.id === id);

  it('lists what waits for a decider, each marked whether they may decide it', async () => {
    const { rows } = await read(lead.principal, (ctx) =>
      listRegularisations(ctx, { entityId: E, view: 'waiting' }),
    );
    expect(find(rows, askerFix)).toMatchObject({ canDecide: true, employeeName: asker.name });
    expect(find(rows, strangerFix)).toBeUndefined();
    const gmRows = await pages(gm.principal, (ctx, cursor) =>
      listRegularisations(ctx, { entityId: E, view: 'waiting', cursor }),
    );
    expect(find(gmRows, strangerFix)?.canDecide).toBe(false);
    const hrRows = await pages(hr.principal, (ctx, cursor) =>
      listRegularisations(ctx, { entityId: E, view: 'waiting', cursor }),
    );
    expect(find(hrRows, strangerFix)?.canDecide).toBe(true);
  });

  it('lists the caller’s own, which they may take back and never decide', async () => {
    const { rows } = await read(asker.principal, (ctx) =>
      listRegularisations(ctx, { view: 'mine' }),
    );
    expect(rows.map((r) => r.id)).toEqual([askerFix]);
    expect(rows[0]).toMatchObject({ askedByMe: true, canDecide: false });
    // My attendance shows one company's corrections at a time.
    const both = await createTestPrincipal('hr_admin', [E, OTHER], { id: asker.principal.id });
    const of = async (entityId: number) =>
      (await read(both, (ctx) => listRegularisations(ctx, { entityId, view: 'mine' }))).rows.map(
        (r) => r.id,
      );
    expect(await of(E)).toEqual([askerFix]);
    expect(await of(OTHER)).toEqual([]);
  });
});

describe('listAttendanceSites', () => {
  it('reads a company’s offices, and refuses a company outside the request', async () => {
    // One office of this file's own, made once and kept: the field app's pull of company 2
    // carries every office, so a run never adds another.
    const site = '01990000-0000-7000-8000-0000e2a70001';
    await asMigrator(
      (m) => m`insert into attendance_sites (id, entity_id, name, kind, lat, lng, radius_m,
                                             created_by)
               values (${site}, ${E}, 'hr2q office', 'office', 28.0229, 73.3119, 200,
                       ${hr.principal.id})
               on conflict (id) do nothing`,
    );
    const { sites } = await read(asker.principal, (ctx) =>
      listAttendanceSites(ctx, { entityId: E }),
    );
    expect(sites.find((s) => s.id === site)).toMatchObject({ kind: 'office', radiusM: 200 });
    await expect(
      read(asker.principal, (ctx) => listAttendanceSites(ctx, { entityId: 1 })),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('attendanceMonthTotals', () => {
  it('reads every person’s leave, however many people are asked at once', async () => {
    // HR4's sheet asks for a whole company. The leave definer answers at most LEAVE_DAYS_BLOCK
    // people a call, so the asker, last of LEAVE_DAYS_BLOCK + 1, is read in a second block.
    const type = '01990000-0000-7000-8000-0000e2a70002';
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into leave_types (id, entity_id, name, days_per_year, carries_forward,
                   is_paid, created_by)
                 values (${type}, ${E}, 'hr2q leave', 12, false, true, ${hr.principal.id})
                 on conflict (id) do nothing`;
        await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date,
                   to_date, days, state, requested_by, decided_by, decided_at)
                 values (${newId()}, ${E}, ${asker.employeeId}, ${type}, '2020-11-02',
                         '2020-11-03', 2, 'approved', ${asker.principal.id}, ${hr.principal.id},
                         now())`;
      }),
    );
    const others = Array.from({ length: LEAVE_DAYS_BLOCK }, () => ({
      id: newId(),
      entityId: E,
      shiftId: shift,
      joinedOn: '2020-01-01',
      leftOn: null,
    }));
    const mine = {
      id: asker.employeeId,
      entityId: E,
      shiftId: shift,
      joinedOn: '2020-01-01',
      leftOn: null,
    };
    const totals = await read(hr.principal, (ctx) =>
      attendanceMonthTotals(ctx.tx, [...others, mine], '2020-11', NOW),
    );
    expect(totals.size).toBe(LEAVE_DAYS_BLOCK + 1);
    expect(totals.get(asker.employeeId)?.onLeave).toBe(2);
    const alone = await read(hr.principal, (ctx) =>
      attendanceMonthTotals(ctx.tx, [mine], '2020-11', NOW),
    );
    expect(alone.get(asker.employeeId)).toEqual(totals.get(asker.employeeId));
  });
});
