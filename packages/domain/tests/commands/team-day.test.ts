import { newId, type Principal, type TargetPeriod, type TeamProgressDto } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestExecutive,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  testPhone,
  testTag,
  tierId,
  writeTeamHistory,
  type TeamChange,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ASK_TOOLS } from '../../src/ai/ask/tools';
import type { AiProvider } from '../../src/ai/provider';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { inviteUser } from '../../src/commands/admin/invite-user';
import { setUserRoles } from '../../src/commands/admin/set-user-roles';
import { archiveTeam, renameTeam } from '../../src/commands/admin/teams';
import { suspendUser } from '../../src/commands/admin/user-status';
import { createLead } from '../../src/commands/crm/create-lead';
import { setTarget } from '../../src/commands/sales/set-target';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { myProgress, teamProgress } from '../../src/queries/sales/targets';

// A team's figures count the work done while a person was in it (docs/05-database.md §6.1, PRD
// TEL-06), read as a team lead reads them, and the record they come from
// (team_membership_changes) as the commands leave it. The days are of May 2031, so no other row
// of the database falls in them; the people and teams are this file's own, in companies 2 and 3.

vi.setConfig({ testTimeout: 60_000 });
afterAll(closeDb);

const E = 2;
const OTHER = 3;
const RUN = testTag(6);
/** A moment of May 2031 in India: the week of the 14th starts on Monday the 12th. */
const at = (day: number, time: string) =>
  new Date(`2031-05-${String(day).padStart(2, '0')}T${time}+05:30`);
/** The start of the record for a person who was there long before. */
const LONG_AGO = '2031-01-01T00:00:00+05:30';

let exec: Principal;
let outcome: string;

beforeAll(async () => {
  exec = await createTestExecutive();
  const [row] = await asMigrator(
    (m) => m<{ id: string }[]>`select id from call_dispositions
      where entity_id is null and segment is null and archived_at is null order by position limit 1`,
  );
  if (!row) throw new Error('no call outcome seeded');
  outcome = row.id;
});

function run<T = unknown>(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
  now?: Date,
): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox, ...(now === undefined ? {} : { now }) }, input),
  ) as Promise<T>;
}

interface Teams {
  a: string;
  b: string;
  leadA: Principal;
  leadB: Principal;
}

/** Two teams of a company, each with a team lead who has been there long. */
async function twoTeams(entityId = E): Promise<Teams> {
  const [a, b] = [
    await createTestTeam(entityId, 'day team A'),
    await createTestTeam(entityId, 'day team B'),
  ];
  const leadOf = async (teamId: string, name: string) => {
    const user = await createTestUser([{ entityId, roleKey: 'sales_team_lead', teamId }], { name });
    await writeTeamHistory(user.id, entityId, [{ teamId, from: LONG_AGO }]);
    return createTestPrincipal('sales_team_lead', [entityId], { id: user.id, teamId });
  };
  return { a, b, leadA: await leadOf(a, 'Day Lead A'), leadB: await leadOf(b, 'Day Lead B') };
}

interface Caller {
  id: string;
  name: string;
  principal: Principal;
  /** A lead of theirs, which their calls and stage moves are on. */
  lead: { id: string; accountId: string };
}

/** A caller of a company, in the team they are in after these changes. */
async function caller(name: string, history: readonly TeamChange[], entityId = E): Promise<Caller> {
  const teamId = history.at(-1)?.teamId ?? null;
  const user = await createTestUser(
    [{ entityId, roleKey: 'tele_caller_cc', ...(teamId === null ? {} : { teamId }) }],
    { name },
  );
  const principal = await createTestPrincipal('tele_caller_cc', [entityId], {
    id: user.id,
    ...(teamId === null ? {} : { teamId }),
  });
  await writeTeamHistory(user.id, entityId, history);
  return { id: user.id, name, principal, lead: await leadOf(principal, entityId) };
}

async function leadOf(owner: Principal, entityId = E): Promise<Caller['lead']> {
  const lead = await run<{ id: string }>(owner, createLead, {
    entityId,
    pipelineKey: 'farmer_pumps',
    contact: { name: 'Team day customer', phone: testPhone() },
    account: { type: 'farm' },
    site: { type: 'borewell', village: 'Phulera', pin: '303338' },
  });
  const [row] = await asMigrator(
    (m) => m<{ account_id: string }[]>`
      select account_id from opportunities where id = ${lead.id}`,
  );
  if (!row) throw new Error('no lead');
  return { id: lead.id, accountId: row.account_id };
}

/** What a person did at a moment, written as the rows their commands would leave. */
const did = {
  call: (who: Caller, when: Date, entityId = E) =>
    asMigrator(
      (m) => m`insert into calls (id, entity_id, opportunity_id, caller_id, direction,
                                  number_series, disposition_id, attempt_no, started_at)
               values (${newId()}, ${entityId}, ${who.lead.id}, ${who.id}, 'outbound', 'manual',
                       ${outcome}, 1, ${when})`,
    ),
  qualify: (who: Caller, when: Date, lead = who.lead) =>
    asMigrator(
      (m) => m`insert into activities (id, entity_id, opportunity_id, account_id, type,
                                       actor_principal_id, payload_json, created_at)
               values (${newId()}, ${E}, ${lead.id}, ${lead.accountId}, 'stage_moved', ${who.id},
                       ${m.json({ toStageKey: 'qualified' })}, ${when})`,
    ),
  /** An order confirmed on their lead, whose sizing of the day before gives its kW. */
  order: (who: Caller, when: Date, kw: number) =>
    asMigrator((m) =>
      m.begin(async (tx) => {
        const sized = new Date(when.getTime() - 86_400_000);
        const id = newId();
        await tx`insert into sizings (id, entity_id, opportunity_id, kind, inputs_json, result_json,
                                      in_bounds, reasons_json, engine_version, created_by, created_at)
          values (${newId()}, ${E}, ${who.lead.id}, 'rooftop', '{}'::jsonb,
                  ${tx.json({ rooftop: { recommendedKwp: kw } })}, true, '[]'::jsonb, 'test',
                  ${who.id}, ${sized})`;
        await tx`set local session_replication_role = replica`;
        await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id,
                    account_id, account_type, tier_id, place_of_supply_state, supply_kind, state,
                    confirmed_at, confirmed_by, subtotal, cgst, sgst, igst, tax_total, round_off,
                    grand_total, created_by)
          values (${id}, ${E}, ${`DAY/${id}`}, '2098-99', ${newId()}, ${who.lead.id},
                  ${who.lead.accountId}, 'farm', ${tierId('dealer')}, '08', 'intra', 'confirmed',
                  ${when}, ${who.id}, 0, 0, 0, 0, 0, 0, 0, ${who.id})`;
      }),
    ),
};

type Figures = Record<'calls' | 'qualified' | 'orders' | 'kw', number>;
const figuresOf = (metrics: TeamProgressDto['team']): Figures =>
  Object.fromEntries(metrics.map((m) => [m.metric, m.actual])) as Figures;

/** The team lead's own team for the period that holds `now`. */
async function progress(lead: Principal, period: TargetPeriod, now: Date, entityId = E) {
  const [team] = await asPrincipal(lead, (ctx) => teamProgress(ctx, { entityId, period }, now));
  if (team === undefined) throw new Error('no team');
  return {
    team: figuresOf(team.team),
    rows: Object.fromEntries(
      team.leaderboard.map((r) => [
        r.callerName,
        {
          ...figuresOf(r.metrics),
          target: r.metrics[0]?.target,
          joinedAt: r.joinedAt,
          leftAt: r.leftAt,
          inTeam: r.inTeam,
          whyNoTarget: r.whyNoTarget,
        },
      ]),
    ),
  };
}

const calls = async (lead: Principal, period: TargetPeriod, now: Date) =>
  (await progress(lead, period, now)).team.calls;

/** A person's record in a company, oldest first. */
const recordOf = (userId: string, entityId = E) =>
  asMigrator(
    (m) => m<{ team_id: string | null; from_at: Date; changed_by: string | null }[]>`
      select team_id, from_at, changed_by from team_membership_changes
       where user_id = ${userId} and entity_id = ${entityId} order by from_at`,
  );
const teamsOf = async (userId: string, entityId = E) =>
  (await recordOf(userId, entityId)).map((r) => r.team_id);

describe('a team’s figures count the work done while a person was in it', () => {
  it('a move in the middle of a month, at midnight in India: each team keeps its own days', async () => {
    const t = await twoTeams();
    const mover = await caller('Day Mover', [
      { teamId: t.a, from: LONG_AGO },
      { teamId: t.b, from: at(14, '00:00:00') },
    ]);
    // The last second in A, the first moment in B, and one on another day of each.
    await did.call(mover, at(5, '11:00:00'));
    await did.call(mover, at(13, '23:59:59'));
    await did.call(mover, at(14, '00:00:00'));
    await did.call(mover, at(16, '10:00:00'));
    await did.qualify(mover, at(13, '15:00:00'));
    await did.order(mover, at(13, '16:00:00'), 3.5);

    expect(await calls(t.leadA, 'month', at(16, '12:00:00'))).toBe(2);
    expect(await calls(t.leadB, 'month', at(16, '12:00:00'))).toBe(2);
    expect(await calls(t.leadA, 'week', at(16, '12:00:00'))).toBe(1);
    expect(await calls(t.leadB, 'week', at(16, '12:00:00'))).toBe(2);
    expect(await calls(t.leadA, 'day', at(13, '12:00:00'))).toBe(1);
    expect(await calls(t.leadB, 'day', at(13, '12:00:00'))).toBe(0);
    expect(await calls(t.leadA, 'day', at(14, '12:00:00'))).toBe(0);
    expect(await calls(t.leadB, 'day', at(14, '12:00:00'))).toBe(1);

    const a = await progress(t.leadA, 'month', at(16, '12:00:00'));
    expect(a.team).toEqual({ calls: 2, qualified: 1, orders: 1, kw: 3.5 });
    expect(a.rows['Day Mover']).toEqual({
      calls: 2,
      qualified: 1,
      orders: 1,
      kw: 3.5,
      target: null,
      joinedAt: null,
      leftAt: at(14, '00:00:00').toISOString(),
      inTeam: false,
      whyNoTarget: null,
    });
    const b = await progress(t.leadB, 'month', at(16, '12:00:00'));
    expect(b.team).toEqual({ calls: 2, qualified: 0, orders: 0, kw: 0 });
    expect(b.rows['Day Mover']).toMatchObject({
      calls: 2,
      joinedAt: at(14, '00:00:00').toISOString(),
      leftAt: null,
      inTeam: true,
    });
  });

  it('a move in the middle of a day: the second before and the second after', async () => {
    const t = await twoTeams();
    const mover = await caller('Day Midday', [
      { teamId: t.a, from: LONG_AGO },
      { teamId: t.b, from: at(14, '13:00:00') },
    ]);
    await did.call(mover, at(14, '13:00:01'));
    // Begun before the move and saved after the one above, so after the move.
    await did.call(mover, at(14, '12:59:59'));
    expect(await calls(t.leadA, 'day', at(14, '18:00:00'))).toBe(1);
    expect(await calls(t.leadB, 'day', at(14, '18:00:00'))).toBe(1);
  });

  it('two moves in a day, back to the first team: every stay counts, and only where it was', async () => {
    const t = await twoTeams();
    const mover = await caller('Day There And Back', [
      { teamId: t.a, from: LONG_AGO },
      { teamId: t.b, from: at(14, '11:00:00') },
      { teamId: t.a, from: at(14, '15:00:00') },
    ]);
    for (const time of ['10:00:00', '11:30:00', '12:00:00', '16:00:00']) {
      await did.call(mover, at(14, time));
    }
    const a = await progress(t.leadA, 'day', at(14, '18:00:00'));
    expect(a.team.calls).toBe(2);
    // Back since: the way in is later than the way out.
    expect(a.rows['Day There And Back']).toMatchObject({
      calls: 2,
      joinedAt: at(14, '15:00:00').toISOString(),
      leftAt: at(14, '11:00:00').toISOString(),
      inTeam: true,
    });
    const b = await progress(t.leadB, 'day', at(14, '18:00:00'));
    expect(b.team.calls).toBe(2);
    expect(b.rows['Day There And Back']).toMatchObject({
      calls: 2,
      joinedAt: at(14, '11:00:00').toISOString(),
      leftAt: at(14, '15:00:00').toISOString(),
      inTeam: false,
    });
  });

  it('somebody suspended, gone, or in a role that logs no calls keeps their days in the total', async () => {
    const t = await twoTeams();
    const stays: TeamChange[] = [{ teamId: t.a, from: LONG_AGO }];
    const suspended = await caller('Day Suspended', stays);
    const gone = await caller('Day Gone', stays);
    const storekeeper = await caller('Day Other Role', stays);
    const removed = await caller('Day Removed', stays);
    for (const who of [suspended, gone, storekeeper, removed]) {
      await did.call(who, at(14, '10:00:00'));
    }
    await asMigrator(async (m) => {
      await m`update users set status = 'suspended' where id = ${suspended.id}`;
      await m`update users set status = 'offboarded' where id = ${gone.id}`;
      await m`update user_entity_roles set role_id = (select id from roles where key = 'field_engineer')
               where user_id = ${storekeeper.id}`;
      await m`delete from user_entity_roles where user_id = ${removed.id}`;
    });
    // Taken out of the company the day after, as the record would have it.
    await writeTeamHistory(removed.id, E, [...stays, { teamId: null, from: at(15, '10:00:00') }]);
    const a = await progress(t.leadA, 'day', at(14, '18:00:00'));
    expect(a.team.calls).toBe(4);
    for (const who of [suspended, gone, storekeeper, removed]) {
      expect({ name: who.name, ...a.rows[who.name] }).toMatchObject({ calls: 1, inTeam: false });
    }
  });

  it('says why somebody has no target there, and nothing of who has one or has left', async () => {
    const t = await twoTeams();
    const stays: TeamChange[] = [{ teamId: t.a, from: LONG_AGO }];
    const aimed = await caller('Day Aimed', stays);
    const unset = await caller('Day Unset', stays);
    const suspended = await caller('Day Suspended', stays);
    const gone = await caller('Day Gone', stays);
    const storekeeper = await caller('Day Other Role', stays);
    const both = await caller('Day Suspended Storekeeper', stays);
    const left = await caller('Day Left', stays);
    const leftSuspended = await caller('Day Left Suspended', stays);
    const everyone = [aimed, unset, suspended, gone, storekeeper, both, left, leftSuspended];
    for (const who of everyone) await did.call(who, at(14, '10:00:00'));
    // A target each for the day, so nobody but one is without for want of a target.
    for (const who of everyone.filter((w) => w !== unset)) {
      await run(t.leadA, setTarget, {
        entityId: E,
        scope: 'caller',
        subjectId: who.id,
        metric: 'calls',
        period: 'day',
        startsOn: '2031-05-01',
        value: 40,
      });
    }
    await asMigrator(async (m) => {
      await m`update users set status = 'suspended'
               where id = any (${[suspended.id, both.id, leftSuspended.id]})`;
      await m`update users set status = 'offboarded' where id = ${gone.id}`;
      await m`update user_entity_roles
                 set role_id = (select id from roles where key = 'field_engineer')
               where user_id = any (${[storekeeper.id, both.id]})`;
      await m`update user_entity_roles set team_id = ${t.b}
               where user_id = any (${[left.id, leftSuspended.id]})`;
    });
    for (const who of [left, leftSuspended]) {
      await writeTeamHistory(who.id, E, [...stays, { teamId: t.b, from: at(14, '12:00:00') }]);
    }
    const why = async (period: TargetPeriod) => {
      const { rows } = await progress(t.leadA, period, at(14, '18:00:00'));
      return Object.fromEntries(
        everyone.map(({ name }) => [name, [rows[name]?.target, rows[name]?.whyNoTarget]]),
      );
    };
    expect(await why('day')).toEqual({
      'Day Aimed': [40, null],
      'Day Unset': [null, 'not_set'],
      'Day Suspended': [null, 'cannot_sign_in'],
      'Day Gone': [null, 'cannot_sign_in'],
      'Day Other Role': [null, 'logs_no_calls'],
      'Day Suspended Storekeeper': [null, 'cannot_sign_in'],
      'Day Left': [null, null],
      'Day Left Suspended': [null, null],
    });
    // A target of the day is none for the month.
    expect(await why('month')).toMatchObject({
      'Day Aimed': [null, 'not_set'],
      'Day Suspended': [null, 'cannot_sign_in'],
      'Day Left': [null, null],
    });
  });

  it('a person of two companies: a move in one changes nothing in the other', async () => {
    const here = await twoTeams();
    const there = await twoTeams(OTHER);
    const both = await caller('Day Both', [
      { teamId: here.a, from: LONG_AGO },
      { teamId: here.b, from: at(14, '12:00:00') },
    ]);
    await asMigrator(
      (m) => m`insert into user_entity_roles (id, user_id, entity_id, role_id, team_id)
               values (${newId()}, ${both.id}, ${OTHER},
                       (select id from roles where key = 'tele_caller_cc'), ${there.a})`,
    );
    await writeTeamHistory(both.id, OTHER, [{ teamId: there.a, from: LONG_AGO }]);
    const elsewhere = { ...both, lead: await leadOf(there.leadA, OTHER) };
    await did.call(elsewhere, at(14, '10:00:00'), OTHER);
    await did.call(elsewhere, at(14, '16:00:00'), OTHER);
    await did.call(both, at(14, '10:00:00'));
    const other = await progress(there.leadA, 'day', at(14, '18:00:00'), OTHER);
    expect(other.rows['Day Both']).toMatchObject({ calls: 2, joinedAt: null, leftAt: null });
    expect(other.team.calls).toBe(2);
  });

  it('work before the record began counts for the team of the first row, also after a later move', async () => {
    const t = await twoTeams();
    const early = await caller('Day Early', [{ teamId: t.a, from: at(14, '12:00:00') }]);
    await did.call(early, at(6, '10:00:00'));
    await did.call(early, at(14, '10:00:00'));
    expect(await calls(t.leadA, 'month', at(16, '12:00:00'))).toBe(2);
    await asMigrator(
      (m) => m`update user_entity_roles set team_id = ${t.b} where user_id = ${early.id}`,
    );
    await writeTeamHistory(early.id, E, [
      { teamId: t.a, from: at(14, '12:00:00') },
      { teamId: t.b, from: at(15, '09:00:00') },
    ]);
    expect(await calls(t.leadA, 'month', at(16, '12:00:00'))).toBe(2);
    expect(await calls(t.leadB, 'month', at(16, '12:00:00'))).toBe(0);
  });

  it('the role as it stood when the record began has no joining date', async () => {
    const t = await twoTeams();
    const first = await caller('Day First', [{ teamId: t.a, from: '-infinity' }]);
    await did.call(first, at(14, '10:00:00'));
    const a = await progress(t.leadA, 'month', at(16, '12:00:00'));
    expect(a.rows['Day First']).toMatchObject({ calls: 1, joinedAt: null, leftAt: null });
  });

  it('a lead qualified in both teams counts once, for the team of the first time', async () => {
    const t = await twoTeams();
    const mover = await caller('Day Twice Qualified', [
      { teamId: t.a, from: LONG_AGO },
      { teamId: t.b, from: at(14, '12:00:00') },
    ]);
    await did.qualify(mover, at(13, '10:00:00'));
    await did.qualify(mover, at(15, '10:00:00'));
    const month = at(16, '12:00:00');
    expect((await progress(t.leadA, 'month', month)).team.qualified).toBe(1);
    expect((await progress(t.leadB, 'month', month)).team.qualified).toBe(0);
    // On the day itself the period holds only the second time.
    expect((await progress(t.leadB, 'day', at(15, '12:00:00'))).team.qualified).toBe(1);
  });

  it('adds the kW up before it rounds, so the team’s figure is rounded once', async () => {
    const t = await twoTeams();
    for (const name of ['Day Kw One', 'Day Kw Two']) {
      const who = await caller(name, [{ teamId: t.a, from: LONG_AGO }]);
      await did.order(who, at(14, '10:00:00'), 1.004);
    }
    const a = await progress(t.leadA, 'day', at(14, '18:00:00'));
    expect(a.rows['Day Kw One']?.kw).toBe(1);
    expect(a.team.kw).toBe(2.01);
  });

  it('the new team lead reads none of a joiner’s earlier work, and the old one none of the later', async () => {
    const t = await twoTeams();
    const joiner = await caller('Day Joiner', [
      { teamId: t.a, from: LONG_AGO },
      { teamId: t.b, from: at(14, '12:00:00') },
    ]);
    for (const day of [5, 6, 7]) await did.call(joiner, at(day, '10:00:00'));
    await did.order(joiner, at(7, '11:00:00'), 7.5);
    const month = at(16, '12:00:00');
    const b = await progress(t.leadB, 'month', month);
    expect(b.rows['Day Joiner']).toMatchObject({ calls: 0, orders: 0, kw: 0 });
    expect(b.team).toEqual({ calls: 0, qualified: 0, orders: 0, kw: 0 });
    await did.call(joiner, at(15, '10:00:00'));
    expect((await progress(t.leadA, 'month', month)).rows['Day Joiner']?.calls).toBe(3);
  });

  it('lists the callers of now, and who left with work to show; the rows add up to the team', async () => {
    const t = await twoTeams();
    const here = await caller('Day Here', [{ teamId: t.a, from: LONG_AGO }]);
    const idle = await caller('Day Idle', [{ teamId: t.a, from: LONG_AGO }]);
    const left = await caller('Day Left', [
      { teamId: t.a, from: LONG_AGO },
      { teamId: t.b, from: at(14, '12:00:00') },
    ]);
    const leftIdle = await caller('Day Left Idle', [
      { teamId: t.a, from: LONG_AGO },
      { teamId: null, from: at(14, '12:00:00') },
    ]);
    const passing = await caller('Day Passing', [
      { teamId: t.b, from: LONG_AGO },
      { teamId: t.a, from: at(13, '09:00:00') },
      { teamId: null, from: at(14, '12:00:00') },
    ]);
    // Their targets, each set by the team lead they have now.
    const startsOn = '2031-05-01';
    const target = (who: Caller, by: Principal, value: number) =>
      run(by, setTarget, {
        entityId: E,
        scope: 'caller',
        subjectId: who.id,
        metric: 'calls',
        period: 'month',
        startsOn,
        value,
      });
    await target(here, t.leadA, 10);
    await target(left, t.leadB, 20);
    await did.call(here, at(13, '10:00:00'));
    await did.call(left, at(13, '10:00:00'));
    await did.call(left, at(13, '11:00:00'));
    await did.call(passing, at(13, '12:00:00'));
    await did.call(passing, at(5, '12:00:00'));

    const a = await progress(t.leadA, 'month', at(16, '12:00:00'));
    expect(Object.keys(a.rows)).toEqual([
      'Day Left',
      'Day Here',
      'Day Passing',
      'Day Idle',
      'Day Lead A',
    ]);
    expect(a.rows['Day Here']).toMatchObject({ target: 10, inTeam: true });
    // Gone: the figures of their days here, and no target, which their new team lead reads.
    expect(a.rows['Day Left']).toMatchObject({ calls: 2, target: null, inTeam: false });
    expect(a.rows['Day Passing']).toMatchObject({
      calls: 1,
      joinedAt: at(13, '09:00:00').toISOString(),
      leftAt: at(14, '12:00:00').toISOString(),
    });
    expect(a.rows[idle.name]).toMatchObject({ calls: 0, inTeam: true });
    expect(a.rows[leftIdle.name]).toBeUndefined();
    expect(Object.values(a.rows).reduce((n, r) => n + r.calls, 0)).toBe(a.team.calls);
    // An Executive placed in the team reads every target of the company, and still sees none
    // beside the figures of somebody who left.
    const manager = await createTestPrincipal('general_manager', [E], { teamId: t.a });
    const seen = await progress(manager, 'month', at(16, '12:00:00'));
    expect(seen.rows['Day Left']).toMatchObject({ calls: 2, target: null });
  });

  it('Ask tells the callers of now, and the work of everybody', async () => {
    const t = await twoTeams();
    await caller('Day Ask Here', [{ teamId: t.a, from: LONG_AGO }]);
    const left = await caller('Day Ask Left', [
      { teamId: t.a, from: LONG_AGO },
      { teamId: t.b, from: at(14, '12:00:00') },
    ]);
    await did.call(left, at(13, '10:00:00'));
    const lookup = ASK_TOOLS.find((tool) => tool.name === 'targets_progress');
    const answer = await lookup?.run(
      {
        principal: t.leadA,
        entityIds: [E],
        requestId: newId(),
        provider: {} as AiProvider,
        now: at(16, '12:00:00'),
        companies: new Map(),
      },
      {},
    );
    // The caller and the team lead, who logs calls too; the one who left is not a caller of theirs.
    const teams = (answer?.data.teams ?? []) as { callers: number; metrics: object[] }[];
    expect(teams.map((x) => x.callers)).toEqual([2]);
    expect(teams[0]?.metrics[0]).toMatchObject({ metric: 'calls', actual: 1 });
  });

  it('a person’s own figure and target are the same before and after a move', async () => {
    const t = await twoTeams();
    const who = await caller('Day Own', [{ teamId: t.a, from: LONG_AGO }]);
    await run(t.leadA, setTarget, {
      entityId: E,
      scope: 'caller',
      subjectId: who.id,
      metric: 'calls',
      period: 'month',
      startsOn: '2031-05-01',
      value: 8,
    });
    await did.call(who, at(13, '10:00:00'));
    await did.call(who, at(15, '10:00:00'));
    const own = async () => {
      const [mine] = await asPrincipal(who.principal, (ctx) =>
        myProgress(ctx, {}, at(16, '12:00:00')),
      );
      return mine?.periods.find((p) => p.period === 'month')?.metrics[0];
    };
    const before = await own();
    expect(before).toEqual({ metric: 'calls', target: 8, actual: 2, fraction: 0.25 });
    await asMigrator(
      (m) => m`update user_entity_roles set team_id = ${t.b} where user_id = ${who.id}`,
    );
    await writeTeamHistory(who.id, E, [
      { teamId: t.a, from: LONG_AGO },
      { teamId: t.b, from: at(14, '12:00:00') },
    ]);
    expect(await own()).toEqual(before);
  });
});

describe('what is written of who was in which team', () => {
  const give = (
    userId: string,
    roles: { entityId: number; teamId: string | null }[],
    by: Principal = exec,
  ) =>
    run(by, setUserRoles, {
      userId,
      entityRoles: roles.map((r) => ({ ...r, roleKey: 'tele_caller_cc' })),
    });

  const invite = async (roles: { entityId: number; teamId: string | null }[]) => {
    const person = await run<{ id: string }>(exec, inviteUser, {
      displayName: 'Day Invited',
      email: `day-${RUN.toLowerCase()}-${testTag(6).toLowerCase()}@shakti.test`,
      entityRoles: roles.map((r) => ({ ...r, roleKey: 'tele_caller_cc' })),
    });
    return person.id;
  };

  it('an invitation: the first row, with the team or with none, and who saved it', async () => {
    const team = await createTestTeam(E, 'record team');
    const before = Date.now();
    const placed = await invite([{ entityId: E, teamId: team }]);
    const [row, ...more] = await recordOf(placed);
    expect(more).toEqual([]);
    expect(row).toMatchObject({ team_id: team, changed_by: exec.id });
    expect(row?.from_at.getTime()).toBeGreaterThanOrEqual(before - 1_000);
    expect(row?.from_at.getTime()).toBeLessThanOrEqual(Date.now() + 1_000);
    expect(await teamsOf(await invite([{ entityId: E, teamId: null }]))).toEqual([null]);
  });

  it('another team: one row; the same roles saved again: none; the company taken away: no team', async () => {
    const [first, second] = [
      await createTestTeam(E, 'record team'),
      await createTestTeam(E, 'record team'),
    ];
    const other = await createTestTeam(OTHER, 'record team');
    const who = await invite([
      { entityId: E, teamId: first },
      { entityId: OTHER, teamId: other },
    ]);
    await give(who, [
      { entityId: E, teamId: second },
      { entityId: OTHER, teamId: other },
    ]);
    expect(await teamsOf(who)).toEqual([first, second]);
    expect(await teamsOf(who, OTHER)).toEqual([other]);
    // The command deletes the role rows and writes them again; the team is the same.
    await give(who, [
      { entityId: E, teamId: second },
      { entityId: OTHER, teamId: other },
    ]);
    expect(await teamsOf(who)).toEqual([first, second]);
    expect(await teamsOf(who, OTHER)).toEqual([other]);
    // Another role with the same team is no change of team either.
    await run(exec, setUserRoles, {
      userId: who,
      entityRoles: [
        { entityId: E, roleKey: 'tele_caller_lc', teamId: second },
        { entityId: OTHER, roleKey: 'tele_caller_cc', teamId: other },
      ],
    });
    expect(await teamsOf(who)).toEqual([first, second]);
    await give(who, [{ entityId: E, teamId: second }]);
    expect(await teamsOf(who)).toEqual([first, second]);
    expect(await teamsOf(who, OTHER)).toEqual([other, null]);
    // Somebody back in the company: one row again.
    await give(who, [
      { entityId: E, teamId: second },
      { entityId: OTHER, teamId: other },
    ]);
    expect(await teamsOf(who, OTHER)).toEqual([other, null, other]);
  });

  it('suspended, a team renamed or archived: nothing', async () => {
    const [team, empty] = [
      await createTestTeam(E, 'record team'),
      await createTestTeam(E, 'record team'),
    ];
    const who = await invite([{ entityId: E, teamId: empty }]);
    await give(who, [{ entityId: E, teamId: team }]);
    await run(exec, suspendUser, { userId: who });
    await run(exec, renameTeam, { teamId: team, name: `Renamed ${testTag(8)}` });
    await run(exec, archiveTeam, { teamId: empty });
    expect(await teamsOf(who)).toEqual([empty, team]);
  });

  it('a save that fails leaves nothing, and a role moved to another person is recorded for both', async () => {
    const team = await createTestTeam(E, 'record team');
    const who = await invite([{ entityId: E, teamId: team }]);
    const other = (await createTestUser([])).id;
    await asMigrator((m) =>
      m
        .begin(async (tx) => {
          await tx`update user_entity_roles set team_id = null where user_id = ${who}`;
          throw new Error('stopped');
        })
        .catch(() => undefined),
    );
    expect(await teamsOf(who)).toEqual([team]);
    await asMigrator(
      (m) => m`update user_entity_roles set user_id = ${other} where user_id = ${who}`,
    );
    expect(await teamsOf(who)).toEqual([team, null]);
    expect(await teamsOf(other)).toEqual([team]);
  });

  it('two saves at once are dated in the order they were saved, not the order they began', async () => {
    const [start, one, two] = [
      await createTestTeam(E, 'record team'),
      await createTestTeam(E, 'record team'),
      await createTestTeam(E, 'record team'),
    ];
    const who = await invite([{ entityId: E, teamId: start }]);
    let begun: () => void = () => undefined;
    const hasBegun = new Promise<void>((resolve) => (begun = resolve));
    let go: () => void = () => undefined;
    const mayGo = new Promise<void>((resolve) => (go = resolve));
    // The save that begins first is saved last.
    const last = asMigrator((m) =>
      m.begin(async (tx) => {
        const [row] = await tx<{ at: Date }[]>`select now() as at`;
        begun();
        await mayGo;
        await tx`update user_entity_roles set team_id = ${two} where user_id = ${who}`;
        return row?.at;
      }),
    );
    await hasBegun;
    await asMigrator(
      (m) => m`update user_entity_roles set team_id = ${one} where user_id = ${who}`,
    );
    const clock = () =>
      asMigrator(async (m) => (await m<{ at: Date }[]>`select clock_timestamp() as at`)[0]?.at);
    const released = await clock();
    go();
    const began = await last;
    const rows = await recordOf(who);
    expect(rows.map((r) => r.team_id)).toEqual([start, one, two]);
    expect(rows[1]?.from_at.getTime()).toBeGreaterThanOrEqual(began?.getTime() ?? Infinity);
    // Dated as it was saved, after the wait, never when its transaction began.
    expect(rows[2]?.from_at.getTime()).toBeGreaterThanOrEqual(released?.getTime() ?? Infinity);
  });

  it('a save waits for whoever holds the person’s team, as the move of their work does', async () => {
    const [start, next] = [
      await createTestTeam(E, 'record team'),
      await createTestTeam(E, 'record team'),
    ];
    const who = await invite([{ entityId: E, teamId: start }]);
    const save = () =>
      asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local lock_timeout = '300ms'`;
          await tx`update user_entity_roles set team_id = ${next} where user_id = ${who}`;
        }),
      );
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(
                   hashtextextended('team-of:' || ${E}::text || ':' || ${who}::text, 0))`;
        await expect(save()).rejects.toMatchObject({ code: '55P03' });
      }),
    );
    expect(await teamsOf(who)).toEqual([start]);
    await save();
    expect(await teamsOf(who)).toEqual([start, next]);
  });

  it('twenty saves by two Executives at once end with the role and the record agreeing', async () => {
    const teams = [
      await createTestTeam(E, 'record team'),
      await createTestTeam(E, 'record team'),
      null,
    ];
    const who = await invite([{ entityId: E, teamId: teams[0] ?? null }]);
    const second = await createTestPrincipal('executive');
    const save = async (by: Principal, from: number) => {
      for (let i = 0; i < 10; i += 1) {
        await give(who, [{ entityId: E, teamId: teams[(from + i) % 3] ?? null }], by);
      }
    };
    await Promise.all([save(exec, 0), save(second, 1)]);
    const [role] = await asMigrator(
      (m) => m<{ team_id: string | null }[]>`
        select team_id from user_entity_roles where user_id = ${who} and entity_id = ${E}`,
    );
    const rows = await recordOf(who);
    expect(rows.at(-1)?.team_id).toBe(role?.team_id);
    // Every row says something new.
    rows.forEach((row, i) => {
      if (i > 0) expect(row.team_id).not.toBe(rows[i - 1]?.team_id);
    });
  });
});
