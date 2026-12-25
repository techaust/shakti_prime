import {
  newId,
  type CheckInReviewsDto,
  type Principal,
  type RegularisationDto,
  type RoleKey,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  principalFor,
  withoutIds,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { failureOf, runCommand } from '../../src/command/run-command';
import { reviewCheckIns } from '../../src/commands/hr/check-in-reviews';
import { withdrawLeave } from '../../src/commands/hr/leave';
import {
  approveRegularisation,
  cancelRegularisation,
  rejectRegularisation,
  requestRegularisation,
} from '../../src/commands/hr/regularisations';
import type { AttendanceDay } from '../../src/hr/attendance-day';
import { attendancePerson, loadAttendanceDays } from '../../src/hr/attendance-load';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { heldCommand, meets } from '../held-command';

afterAll(closeDb);

// HR2 (docs/03-roadmap-appendix/phase5.md §7.4, PRD HR-01): a request to correct a day changes the
// day only once approved; a check-in under review counts only once accepted; nobody decides their
// own day, check-in or request; a team lead decides only for the people they manage, and the GM and
// the Project Manager, who read the company, only for their own team. The people, shift and days
// are this file's own, in company 2 (company 1 is the wrong one); the days are in November 2026,
// all in the past.

const E = 2;
const OTHER = 1;
const SHA = 'f'.repeat(64);

interface Person {
  principal: Principal;
  employeeId: string;
}

let shift: string;
let hr: Person;
let gm: Person;
let pm: Person;
let lead: Person;
let asker: Person;
let stranger: Person;
let report: Person;
let caller: Person;
let otherHr: Principal;

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;
}

async function failure(principal: Principal, command: AnyCommand, input: unknown) {
  const error: unknown = await run(principal, command, input).then(
    () => undefined,
    (e: unknown) => e,
  );
  const e = error as { code?: string; details?: { reason?: unknown } } | undefined;
  return { code: e?.code, reason: e?.details?.reason, stage: failureOf(error)?.stage };
}

/** A person of `role` in company 2 on the staff since 2026, on the day shift, managed by `manager`. */
async function person(role: RoleKey, name: string, manager: string | null = null): Promise<Person> {
  const user = await createTestUser([{ entityId: E, roleKey: role }], { name });
  const employeeId = newId();
  await asMigrator(
    (m) => m`insert into employees (id, entity_id, user_id, name, joined_on, manager_id, shift_id,
                                    created_by)
             values (${employeeId}, ${E}, ${user.id}, ${name}, '2026-01-01', ${manager}, ${shift},
                     ${user.id})`,
  );
  return { principal: await createTestPrincipal(role, [E], { id: user.id }), employeeId };
}

/** A check-in of `who` at an IST time, as the migrator; outside the geofence when for review. */
async function checkIn(
  who: Person,
  at: string,
  type = 'office_in',
  needsReview = false,
): Promise<string> {
  const [event, selfie] = [newId(), newId()];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                  sha256, status, created_by)
               values (${selfie}, ${E}, 'attendance_selfie', 'test', ${`hr2/${selfie}`},
                       'photo.jpg', 'image/jpeg', 1, ${SHA}, 'ready', ${who.principal.id})`;
      await tx`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat,
                 lng, accuracy_m, distance_m, within_geofence, needs_review, selfie_file_id,
                 created_by)
               values (${event}, ${E}, ${who.employeeId}, ${type}, ${`${at}+05:30`}, 28.0229,
                       73.3119, 10, ${needsReview ? 900 : 5}, ${!needsReview}, ${needsReview},
                       ${selfie}, ${who.principal.id})`;
    }),
  );
  return event;
}

/** How `viewer` reads `who`'s day, through the classifier. */
async function dayOf(viewer: Principal, who: Person, date: string): Promise<AttendanceDay> {
  return asPrincipal(viewer, async ({ tx }) => {
    const facts = await attendancePerson(tx, who.employeeId);
    if (facts === undefined) throw new Error('the person is not readable');
    const { days } = await loadAttendanceDays(tx, [facts], date, date, new Date());
    const day = days.get(who.employeeId)?.[0];
    if (day === undefined) throw new Error('no day');
    return day;
  });
}

const ask = (who: Person, onDate: string, more: Record<string, unknown> = {}) => ({
  employeeId: who.employeeId,
  onDate,
  checkInAt: `${onDate}T09:30:00+05:30`,
  checkOutAt: `${onDate}T18:00:00+05:30`,
  reason: 'Forgot to check in',
  ...more,
});

beforeAll(async () => {
  shift = newId();
  const owner = await createTestUser([{ entityId: E, roleKey: 'hr_admin' }]);
  await asMigrator(
    (m) => m`insert into shifts (id, entity_id, name, start_time, end_time, lunch_min, grace_min,
                                 weekly_off_days, created_by)
             values (${shift}, ${E}, ${`hr2 day ${shift.slice(-6)}`}, '09:30', '18:00', 30, 10,
                     '{7}', ${owner.id})`,
  );
  hr = await person('hr_admin', 'hr2 hr');
  gm = await person('general_manager', 'hr2 gm');
  pm = await person('project_manager', 'hr2 pm');
  report = await person('field_engineer', 'hr2 report', pm.employeeId);
  lead = await person('sales_team_lead', 'hr2 lead');
  asker = await person('tele_caller_cc', 'hr2 asker', lead.employeeId);
  stranger = await person('tele_caller_lc', 'hr2 stranger');
  caller = await person('tele_caller_cc', 'hr2 caller', lead.employeeId);
  const other = await createTestUser([{ entityId: OTHER, roleKey: 'hr_admin' }]);
  otherHr = await createTestPrincipal('hr_admin', [OTHER], { id: other.id });
});

describe('hr.regularisation.request', () => {
  it('asks for one’s own day, and HR for anyone; nobody else for someone else', async () => {
    const own = await run<RegularisationDto>(
      asker.principal,
      requestRegularisation,
      ask(asker, '2026-11-02'),
    );
    expect(own).toMatchObject({
      employeeId: asker.employeeId,
      state: 'requested',
      decidedAt: null,
    });
    expect(
      await failure(asker.principal, requestRegularisation, ask(stranger, '2026-11-02')),
    ).toEqual({
      code: 'not_found',
      reason: 'employee_missing',
      stage: 'handler',
    });
    expect(await failure(lead.principal, requestRegularisation, ask(asker, '2026-11-03'))).toEqual({
      code: 'forbidden',
      reason: 'regularisation_for_someone_else',
      stage: 'handler',
    });
    const byHr = await run<RegularisationDto>(
      hr.principal,
      requestRegularisation,
      ask(stranger, '2026-11-03'),
    );
    expect(byHr.state).toBe('requested');
  });

  it('is refused for a company outside the request, and denied without the grant', async () => {
    expect((await failure(otherHr, requestRegularisation, ask(asker, '2026-11-04'))).reason).toBe(
      'employee_missing',
    );
    const agent = principalFor('agent:copilot', [E]);
    expect((await failure(agent, requestRegularisation, ask(asker, '2026-11-04'))).stage).toBe(
      'guard',
    );
  });

  it('refuses a day to come, a day off, a day before joining and a day with no check-in', async () => {
    const reason = async (input: Record<string, unknown>) =>
      (await failure(asker.principal, requestRegularisation, input)).reason;
    expect(await reason(ask(asker, '2099-01-05'))).toBe('regularisation_future_day');
    expect(await reason(ask(asker, '2025-12-31'))).toBe('regularisation_outside_staff_days');
    // Sunday is the shift's day off.
    expect(await reason(ask(asker, '2026-11-22'))).toBe('regularisation_day_off');
    expect(await reason(ask(asker, '2026-11-05', { checkInAt: null }))).toBe(
      'regularisation_needs_check_in',
    );
    expect(await reason(ask(asker, '2026-11-05', { checkInAt: '2026-11-06T09:30:00+05:30' }))).toBe(
      'regularisation_time_outside_day',
    );
    expect(
      await reason(
        ask(asker, '2026-11-05', {
          checkInAt: '2026-11-05T18:00:00+05:30',
          checkOutAt: '2026-11-05T09:30:00+05:30',
        }),
      ),
    ).toBe('regularisation_times_backwards');
  });

  it('keeps at most one waiting request per day', async () => {
    await run(asker.principal, requestRegularisation, ask(asker, '2026-11-06'));
    expect(
      await failure(asker.principal, requestRegularisation, ask(asker, '2026-11-06')),
    ).toMatchObject({
      code: 'conflict',
      reason: 'regularisation_waiting',
    });
  });
});

describe('a day changes only once approved', () => {
  it('leaves the day as it was while waiting or once rejected, and changes it once approved', async () => {
    // Monday 16-11-2026: nothing recorded, absent.
    const date = '2026-11-16';
    expect((await dayOf(asker.principal, asker, date)).status).toBe('absent');
    const first = await run<RegularisationDto>(
      asker.principal,
      requestRegularisation,
      ask(asker, date),
    );
    expect((await dayOf(asker.principal, asker, date)).status).toBe('absent');
    const rejected = await run<RegularisationDto>(lead.principal, rejectRegularisation, {
      id: first.id,
      note: 'You were not in that day',
    });
    // The answer is kept for a repeated press, so the approver's note is not in it: the words stand
    // on the request alone.
    expect(rejected.state).toBe('rejected');
    expect(JSON.stringify(rejected)).not.toMatch(/decisionNote|not in that day/);
    const [kept] = await asMigrator(
      (m) => m<{ note: string | null }[]>`
        select decision_note as note from regularisations where id = ${first.id}`,
    );
    expect(kept?.note).toBe('You were not in that day');
    expect((await dayOf(lead.principal, asker, date)).status).toBe('absent');
    const second = await run<RegularisationDto>(
      asker.principal,
      requestRegularisation,
      ask(asker, date),
    );
    const approved = await run<RegularisationDto>(lead.principal, approveRegularisation, {
      id: second.id,
    });
    expect(approved.state).toBe('approved');
    expect(approved).not.toHaveProperty('decisionNote');
    const day = await dayOf(asker.principal, asker, date);
    expect(day.status).toBe('present');
    expect(day.marks).toEqual(['regularised']);
    expect(day.regularisationId).toBe(second.id);
  });

  it('takes the newest approved request’s times', async () => {
    // Tuesday 17-11-2026: checked in late, no check-out.
    const date = '2026-11-17';
    await checkIn(asker, `${date} 10:15:00`);
    expect(await dayOf(asker.principal, asker, date)).toMatchObject({
      status: 'half_day',
      marks: ['late', 'no_check_out'],
    });
    const out = await run<RegularisationDto>(
      asker.principal,
      requestRegularisation,
      ask(asker, date, { checkInAt: null, checkOutAt: `${date}T18:00:00+05:30` }),
    );
    await run(lead.principal, approveRegularisation, { id: out.id });
    expect(await dayOf(asker.principal, asker, date)).toMatchObject({
      status: 'late',
      marks: ['late', 'regularised'],
    });
    const both = await run<RegularisationDto>(
      asker.principal,
      requestRegularisation,
      ask(asker, date),
    );
    await run(lead.principal, approveRegularisation, { id: both.id });
    expect(await dayOf(asker.principal, asker, date)).toMatchObject({
      status: 'present',
      marks: ['regularised'],
      regularisationId: both.id,
    });
  });

  it('refuses an approval that turns the day round, the request asked while the last was accepted', async () => {
    const date = '2026-11-25';
    const at = (time: string) => `${date}T${time}:00+05:30`;
    await checkIn(asker, `${date} 09:00:00`);
    const first = await run<RegularisationDto>(
      asker.principal,
      requestRegularisation,
      ask(asker, date, { checkInAt: at('15:00'), checkOutAt: at('19:00') }),
    );
    // On two connections: while the approval is not committed, the check-out is asked against 09:00.
    const { waited, other: second } = await meets(
      await heldCommand(lead.principal, approveRegularisation, { id: first.id }),
      () =>
        run<RegularisationDto>(
          asker.principal,
          requestRegularisation,
          ask(asker, date, { checkInAt: null, checkOutAt: at('12:00') }),
        ),
    );
    expect(waited).toBe(true);
    const id = second?.id;
    await expect(run(lead.principal, approveRegularisation, { id })).rejects.toMatchObject({
      code: 'conflict',
      details: {
        reason: 'regularisation_times_backwards',
        dayTimes: { checkInAt: '2026-11-25T09:30:00.000Z', checkOutAt: '2026-11-25T06:30:00.000Z' },
      },
    });
    expect(await dayOf(asker.principal, asker, date)).toMatchObject({
      status: 'late',
      minutesWorked: 240,
      regularisationId: first.id,
    });
    // It still waits, and is turned down like any other.
    expect(
      await run<RegularisationDto>(lead.principal, rejectRegularisation, { id, note: 'Ask again' }),
    ).toMatchObject({ state: 'rejected' });
  });

  it('audits the person, the day, the times, the reason and the state', async () => {
    const date = '2026-11-18';
    const asked = await run<RegularisationDto>(
      asker.principal,
      requestRegularisation,
      ask(asker, date),
    );
    await run(lead.principal, approveRegularisation, { id: asked.id });
    const rows = await asMigrator(
      (m) => m<{ command: string; after: Record<string, unknown> }[]>`
        select command, after_json as after from audit_logs
         where aggregate_id = ${asked.id} order by created_at`,
    );
    expect(rows.map((r) => r.command)).toEqual([
      'hr.regularisation.request',
      'hr.regularisation.approve',
    ]);
    expect(rows[1]?.after).toMatchObject({
      employeeId: asker.employeeId,
      onDate: date,
      askReason: 'Forgot to check in',
      state: 'approved',
    });
  });
});

describe('a day of approved leave that HR cancels', () => {
  /** One day of approved leave of the asker, its day taken off the balance. */
  async function leaveOn(date: string): Promise<string> {
    const [type, leave] = [newId(), newId()];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid, created_by)
                 values (${type}, ${E}, ${`hr2 leave ${type.slice(-6)}`}, 12, false, true, ${gm.principal.id})`;
        await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date,
                   days, state, requested_by, decided_by, decided_at)
                 values (${leave}, ${E}, ${asker.employeeId}, ${type}, ${date}, ${date}, 1, 'approved',
                         ${asker.principal.id}, ${gm.principal.id}, now())`;
        await tx`insert into leave_balances (id, entity_id, employee_id, leave_type_id, kind, days,
                   leave_request_id, created_by)
                 values (${newId()}, ${E}, ${asker.employeeId}, ${type}, 'use', -1, ${leave}, ${gm.principal.id})`;
      }),
    );
    return leave;
  }
  const cancel = (id: string, date: string) =>
    run(hr.principal, withdrawLeave, {
      id,
      lastDayKept: null,
      seenToDate: date,
      reason: 'They came to work',
    });
  const statusOf = async (date: string) => (await dayOf(hr.principal, asker, date)).status;

  it('becomes what its check-ins say: present with them, absent with none', async () => {
    const [came, stayed] = ['2026-11-23', '2026-11-24'];
    await checkIn(asker, `${came} 09:30:00`);
    await checkIn(asker, `${came} 18:00:00`, 'office_out');
    const leaves = [await leaveOn(came), await leaveOn(stayed)];
    expect([await statusOf(came), await statusOf(stayed)]).toEqual(['on_leave', 'on_leave']);
    await cancel(leaves[0] ?? '', came);
    await cancel(leaves[1] ?? '', stayed);
    expect([await statusOf(came), await statusOf(stayed)]).toEqual(['present', 'absent']);
  });

  it('may be corrected again, and one corrected before the leave counts again', async () => {
    const [asked, corrected] = ['2026-11-25', '2026-11-26'];
    const before = await run<RegularisationDto>(
      asker.principal,
      requestRegularisation,
      ask(asker, corrected),
    );
    await run(lead.principal, approveRegularisation, { id: before.id });
    const leaves = [await leaveOn(asked), await leaveOn(corrected)];
    expect(await statusOf(corrected)).toBe('on_leave');
    expect((await failure(asker.principal, requestRegularisation, ask(asker, asked))).reason).toBe(
      'regularisation_day_off',
    );
    await cancel(leaves[0] ?? '', asked);
    await cancel(leaves[1] ?? '', corrected);
    await expect(
      run(asker.principal, requestRegularisation, ask(asker, asked)),
    ).resolves.toMatchObject({ state: 'requested' });
    expect(await dayOf(hr.principal, asker, corrected)).toMatchObject({
      status: 'present',
      regularisationId: before.id,
    });
  });
});

describe('nobody decides their own day or a request they asked for', () => {
  it('refuses one’s own day and one’s own request', async () => {
    const own = await run<RegularisationDto>(
      lead.principal,
      requestRegularisation,
      ask(lead, '2026-11-09'),
    );
    expect(await failure(lead.principal, approveRegularisation, { id: own.id })).toMatchObject({
      code: 'forbidden',
      reason: 'regularisation_own_decision',
    });
    const forAsker = await run<RegularisationDto>(
      hr.principal,
      requestRegularisation,
      ask(asker, '2026-11-09'),
    );
    expect(await failure(hr.principal, approveRegularisation, { id: forAsker.id })).toMatchObject({
      code: 'forbidden',
      reason: 'regularisation_own_request',
    });
    // The person whose day it is did not ask, so does not take it back.
    expect(await failure(asker.principal, cancelRegularisation, { id: forAsker.id })).toMatchObject(
      {
        code: 'forbidden',
      },
    );
    expect(
      (await run<RegularisationDto>(hr.principal, cancelRegularisation, { id: forAsker.id })).state,
    ).toBe('cancelled');
  });

  it('a team lead decides only for the people they manage; the GM and the Project Manager only for their team; another company’s decider not at all', async () => {
    const fix = await run<RegularisationDto>(
      stranger.principal,
      requestRegularisation,
      ask(stranger, '2026-11-10'),
    );
    expect(await failure(lead.principal, approveRegularisation, { id: fix.id })).toMatchObject({
      code: 'not_found',
      reason: 'regularisation_missing',
    });
    for (const p of [gm.principal, pm.principal]) {
      expect(await failure(p, approveRegularisation, { id: fix.id })).toMatchObject({
        code: 'forbidden',
        reason: 'regularisation_outside_scope',
      });
    }
    expect(await failure(otherHr, approveRegularisation, { id: fix.id })).toMatchObject({
      code: 'not_found',
    });
    expect((await failure(caller.principal, approveRegularisation, { id: fix.id })).stage).toBe(
      'guard',
    );
    const mine = await run<RegularisationDto>(
      report.principal,
      requestRegularisation,
      ask(report, '2026-11-10'),
    );
    expect(
      (await run<RegularisationDto>(pm.principal, approveRegularisation, { id: mine.id })).state,
    ).toBe('approved');
    expect(
      (await run<RegularisationDto>(hr.principal, approveRegularisation, { id: fix.id })).state,
    ).toBe('approved');
    expect(
      await failure(hr.principal, rejectRegularisation, { id: fix.id, note: 'Too late now' }),
    ).toMatchObject({
      reason: 'regularisation_transition_not_allowed',
    });
  });
});

describe('hr.regularisation.cancel', () => {
  it('is for the person who asked, never another company’s HR or someone without the grant', async () => {
    const asked = await run<RegularisationDto>(
      caller.principal,
      requestRegularisation,
      ask(caller, '2026-11-13'),
    );
    expect(await failure(otherHr, cancelRegularisation, { id: asked.id })).toMatchObject({
      code: 'not_found',
    });
    expect(await failure(lead.principal, cancelRegularisation, { id: asked.id })).toMatchObject({
      code: 'forbidden',
      reason: 'regularisation_cancel_not_yours',
    });
    const agent = principalFor('agent:copilot', [E]);
    expect((await failure(agent, cancelRegularisation, { id: asked.id })).stage).toBe('guard');
    expect(
      (await run<RegularisationDto>(caller.principal, cancelRegularisation, { id: asked.id }))
        .state,
    ).toBe('cancelled');
  });
});

describe('hr.attendance.review', () => {
  it('counts a check-in under review only once accepted, never once rejected', async () => {
    // Thursday 19-11-2026: both check-ins outside the geofence, waiting.
    const date = '2026-11-19';
    const inAt = await checkIn(asker, `${date} 09:30:00`, 'office_in', true);
    const outAt = await checkIn(asker, `${date} 18:00:00`, 'office_out', true);
    expect(await dayOf(asker.principal, asker, date)).toMatchObject({
      status: 'waiting_review',
      marks: ['outside_geofence'],
    });
    const result = await run<CheckInReviewsDto>(lead.principal, reviewCheckIns, {
      eventIds: [inAt, outAt],
      decision: 'accepted',
    });
    expect(result.reviews.map((r) => [r.eventId, r.decision])).toEqual([
      [inAt, 'accepted'],
      [outAt, 'accepted'],
    ]);
    expect((await dayOf(asker.principal, asker, date)).status).toBe('present');
    expect(
      await failure(hr.principal, reviewCheckIns, {
        eventIds: [inAt],
        decision: 'rejected',
        note: 'Not there',
      }),
    ).toMatchObject({ code: 'conflict', reason: 'check_in_reviewed' });

    // Friday 20-11-2026: rejected, so the day is absent.
    const rejected = await checkIn(asker, '2026-11-20 09:30:00', 'office_in', true);
    await run(lead.principal, reviewCheckIns, {
      eventIds: [rejected],
      decision: 'rejected',
      note: 'Not at the office',
    });
    expect((await dayOf(asker.principal, asker, '2026-11-20')).status).toBe('absent');
  });

  it('refuses one’s own check-in, someone outside one’s team, another company and a check-in not for review', async () => {
    const leadOwn = await checkIn(lead, '2026-11-11 09:30:00', 'office_in', true);
    expect(
      await failure(lead.principal, reviewCheckIns, { eventIds: [leadOwn], decision: 'accepted' }),
    ).toMatchObject({
      code: 'forbidden',
      reason: 'check_in_own_review',
    });
    const strangers = await checkIn(stranger, '2026-11-11 09:30:00', 'office_in', true);
    expect(
      await failure(lead.principal, reviewCheckIns, {
        eventIds: [strangers],
        decision: 'accepted',
      }),
    ).toMatchObject({
      code: 'not_found',
      reason: 'check_in_missing',
    });
    for (const p of [gm.principal, pm.principal]) {
      expect(
        await failure(p, reviewCheckIns, { eventIds: [strangers], decision: 'accepted' }),
      ).toMatchObject({
        code: 'forbidden',
        reason: 'check_in_outside_scope',
      });
    }
    expect(
      await failure(otherHr, reviewCheckIns, { eventIds: [strangers], decision: 'accepted' }),
    ).toMatchObject({
      code: 'not_found',
    });
    expect(
      (
        await failure(caller.principal, reviewCheckIns, {
          eventIds: [strangers],
          decision: 'accepted',
        })
      ).stage,
    ).toBe('guard');
    const inside = await checkIn(asker, '2026-11-11 09:30:00');
    expect(
      await failure(hr.principal, reviewCheckIns, { eventIds: [inside], decision: 'accepted' }),
    ).toMatchObject({
      code: 'validation_failed',
      reason: 'check_in_not_for_review',
    });
    const result = await run<CheckInReviewsDto>(hr.principal, reviewCheckIns, {
      eventIds: [strangers, leadOwn],
      decision: 'accepted',
      note: 'Head office not set yet',
    });
    expect(result.reviews).toHaveLength(2);
  });

  it('audits the decision and the note, never a position or a distance', async () => {
    const event = await checkIn(caller, '2026-11-12 09:30:00', 'office_in', true);
    await run(lead.principal, reviewCheckIns, { eventIds: [event], decision: 'accepted' });
    const rows = await asMigrator(
      (m) => m<{ after: string }[]>`
        select after_json::text as after from audit_logs
         where command = 'hr.attendance.review' and aggregate_id = ${event}`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.after).toContain('"decision": "accepted"');
    expect(withoutIds(rows[0]?.after)).not.toMatch(/lat|lng|distance|900/);
  });
});
