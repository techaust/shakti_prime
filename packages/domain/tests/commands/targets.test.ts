import {
  hasGrant,
  newId,
  type Principal,
  type TargetDto,
  type TargetsGridDto,
} from '@shakti/contracts';
import { loadUserGrants } from '@shakti/db/grants';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  principalFor,
  testPhone,
  writeTeamHistory,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { principalForEntity, resolvePrincipalFromGrants } from '../../src/auth/resolve-principal';
import { failureOf, runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { setTarget } from '../../src/commands/sales/set-target';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { homeCaller } from '../../src/queries/home/home';
import {
  currentStarts,
  myProgress,
  targetsGrid,
  targetsScreen,
  teamProgress,
} from '../../src/queries/sales/targets';

// sales.target.set and the progress queries (docs/03-roadmap-appendix/phase1.md §9, PRD TEL-06):
// a team lead sets the targets of their own team and its callers, the GM those of the company, the
// Executive any; a target holds from the period it starts in until a newer one; the progress of a
// caller counts their own calls whether or not they can still read the lead, and a team lead sees
// their team and no other. The people, teams and rows here are this file's own, in company 2,
// and the figures are synthetic test values, never a client target.

const E = 2;
const NOW = new Date();
const STARTS = currentStarts(NOW);
const FAR_PAST = '2020-01-06';

let teamA: string;
let teamB: string;
let callerA1: Principal;
let callerA2: Principal;
let callerB: Principal;
let noTeam: Principal;
let leadA: Principal;
let leadB: Principal;
let gm: Principal;
let exec: Principal;
let accountsUser: Principal;
let outcome: string;

beforeAll(async () => {
  teamA = await createTestTeam(E, 'target team A');
  teamB = await createTestTeam(E, 'target team B');
  const make = async (
    role: Parameters<typeof principalFor>[0],
    team: string | undefined,
    name: string,
  ) => {
    const user = await createTestUser(
      [{ entityId: E, roleKey: role, ...(team === undefined ? {} : { teamId: team }) }],
      { name },
    );
    return createTestPrincipal(role, [E], {
      id: user.id,
      ...(team === undefined ? {} : { teamId: team }),
    });
  };
  callerA1 = await make('tele_caller_cc', teamA, 'Target Caller A1');
  callerA2 = await make('tele_caller_lc', teamA, 'Target Caller A2');
  callerB = await make('tele_caller_cc', teamB, 'Target Caller B');
  noTeam = await make('tele_caller_cc', undefined, 'Target Caller No Team');
  leadA = await make('sales_team_lead', teamA, 'Target Lead A');
  leadB = await make('sales_team_lead', teamB, 'Target Lead B');
  gm = await make('general_manager', undefined, 'Target GM');
  exec = await make('executive', undefined, 'Target Exec');
  accountsUser = await make('accounts', undefined, 'Target Accounts');
  const [row] = await asMigrator(
    (m) => m<{ id: string }[]>`select id from call_dispositions
      where entity_id is null and segment is null and archived_at is null order by position limit 1`,
  );
  if (!row) throw new Error('no call outcome seeded');
  outcome = row.id;
});

afterAll(closeDb);

function run<T>(principal: Principal, command: AnyCommand, input: unknown, now = NOW): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox, now }, input),
  ) as Promise<T>;
}

async function failure(principal: Principal, input: unknown) {
  const error: unknown = await run(principal, setTarget, input).then(
    () => undefined,
    (e: unknown) => e,
  );
  const e = error as { code?: string; details?: { reason?: unknown } } | undefined;
  return { code: e?.code, reason: e?.details?.reason, stage: failureOf(error)?.stage };
}

const input = (subject: Principal | string, extra: Record<string, unknown> = {}) => ({
  entityId: E,
  scope: 'caller',
  subjectId: typeof subject === 'string' ? subject : subject.id,
  metric: 'calls',
  period: 'day',
  startsOn: STARTS.day,
  value: 20,
  ...extra,
});

describe('sales.target.set: who may set a target', () => {
  it('a team lead sets the target of a caller of their team and of their team', async () => {
    const one = await run<TargetDto>(leadA, setTarget, input(callerA1));
    expect(one).toMatchObject({
      scope: 'caller',
      subjectId: callerA1.id,
      subjectName: 'Target Caller A1',
      teamId: teamA,
      metric: 'calls',
      period: 'day',
      value: 20,
    });
    const team = await run<TargetDto>(
      leadA,
      setTarget,
      input(teamA, { scope: 'team', period: 'week', startsOn: STARTS.week, value: 100 }),
    );
    expect(team).toMatchObject({ scope: 'team', subjectId: teamA, teamId: teamA, value: 100 });
  });

  it('the GM sets the target of any caller of the company and the Executive of any', async () => {
    await expect(run(gm, setTarget, input(callerB))).resolves.toMatchObject({ teamId: teamB });
    await expect(run(exec, setTarget, input(callerA2, { metric: 'orders' }))).resolves.toBeTruthy();
  });

  it('is refused to a team lead for another team’s caller or team', async () => {
    expect(await failure(leadA, input(callerB))).toMatchObject({
      code: 'forbidden',
      reason: 'target_other_team',
    });
    expect(await failure(leadB, input(teamA, { scope: 'team' }))).toMatchObject({
      reason: 'target_other_team',
    });
  });

  it('is refused to a caller, to Accounts and to an agent, whatever it holds', async () => {
    for (const who of [callerA1, accountsUser]) {
      expect(await failure(who, input(callerA1))).toMatchObject({
        code: 'forbidden',
        stage: 'guard',
      });
    }
    const agent = principalFor('agent:copilot', [E], {
      permissions: [{ key: 'sales.targets.write', scope: 'entity' }],
    });
    expect(await failure(agent, input(callerA1))).toMatchObject({ reason: 'people_only' });
  });

  it('is refused for a company outside the request', async () => {
    expect(await failure(leadA, input(callerA1, { entityId: 1 }))).toMatchObject({
      code: 'forbidden',
    });
    const elsewhere = await createTestPrincipal('general_manager', [1]);
    expect(await failure(elsewhere, input(callerA1))).toMatchObject({ code: 'forbidden' });
  });

  it('is refused for a person who is not in the company, or in no team, and for a team that is not visible', async () => {
    expect(await failure(exec, input(newId()))).toMatchObject({ reason: 'target_subject_missing' });
    expect(await failure(exec, input(noTeam))).toMatchObject({ reason: 'target_caller_no_team' });
    expect(await failure(exec, input(newId(), { scope: 'team' }))).toMatchObject({
      reason: 'target_subject_missing',
    });
  });

  it('is refused for a date that does not start its period', async () => {
    // STARTS.day is a day; a week must start on a Monday and a month on the 1st.
    expect(
      await failure(leadA, input(callerA1, { period: 'week', startsOn: '2031-04-02' })),
    ).toMatchObject({ reason: 'target_period_start' });
    expect(
      await failure(leadA, input(callerA1, { period: 'month', startsOn: '2031-04-02' })),
    ).toMatchObject({ reason: 'target_period_start' });
  });

  it('refuses a negative value and a stray field', async () => {
    expect(await failure(leadA, input(callerA1, { value: -1 }))).toMatchObject({
      code: 'validation_failed',
    });
    expect(await failure(leadA, input(callerA1, { surprise: true }))).toMatchObject({
      code: 'validation_failed',
    });
  });

  it('is audited with its figures and sends no event', async () => {
    const set = await run<TargetDto>(
      leadA,
      setTarget,
      input(callerA1, { metric: 'kw', value: 7.5 }),
    );
    const rows = await asMigrator(
      (m) => m<{ command: string; outcome: string; after_json: Record<string, unknown> }[]>`
        select command, outcome, after_json from audit_logs
         where aggregate_id = ${set.id} and command = 'sales.target.set'`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      outcome: 'ok',
      after_json: { targetMetric: 'kw', targetPeriod: 'day', targetValue: 7.5 },
    });
    const events = await asOutboxPublisher(
      (p) => p`select 1 from outbox_events where aggregate_id = ${set.id}`,
    );
    expect(events).toHaveLength(0);
  });
});

describe('the target in force', () => {
  it('holds from the period it starts in until a newer one, and 0 takes it away', async () => {
    const who = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc', teamId: teamA }], {
      name: 'Target Effective',
    });
    const me = await createTestPrincipal('tele_caller_cc', [E], { id: who.id, teamId: teamA });
    const day = (n: number) => input(me, { startsOn: STARTS.day, value: n });
    // Set for a day far in the past: it still holds today.
    await run(leadA, setTarget, input(me, { startsOn: FAR_PAST, period: 'week', value: 50 }));
    await run(leadA, setTarget, input(me, { startsOn: FAR_PAST, value: 10 }));
    const read = async () => {
      const [mine] = await asPrincipal(me, (ctx) => myProgress(ctx, {}, NOW));
      return mine?.periods;
    };
    let periods = await read();
    expect(periods?.find((p) => p.period === 'day')?.metrics[0]).toMatchObject({
      metric: 'calls',
      target: 10,
      actual: 0,
      fraction: 0,
    });
    expect(periods?.find((p) => p.period === 'week')?.metrics[0]?.target).toBe(50);
    expect(periods?.find((p) => p.period === 'month')?.metrics[0]?.target).toBeNull();

    // A newer one replaces it from its own period.
    await run(leadA, setTarget, day(30));
    periods = await read();
    expect(periods?.find((p) => p.period === 'day')?.metrics[0]?.target).toBe(30);

    // A target that starts tomorrow does not count today.
    const tomorrow = new Date(NOW.getTime() + 2 * 86_400_000);
    await run(leadA, setTarget, input(me, { startsOn: currentStarts(tomorrow).day, value: 99 }));
    periods = await read();
    expect(periods?.find((p) => p.period === 'day')?.metrics[0]?.target).toBe(30);

    // 0 takes it away: no target, no fraction.
    await run(leadA, setTarget, day(0));
    periods = await read();
    expect(periods?.find((p) => p.period === 'day')?.metrics[0]).toMatchObject({
      target: null,
      fraction: null,
    });
  });
});

describe('progress', () => {
  let leadId: string;
  let colleagueLead: string;
  let progressCaller: Principal;
  let colleague: Principal;

  const phone = () => testPhone();
  async function leadOf(owner: Principal): Promise<string> {
    const lead = await run<{ id: string }>(owner, createLead, {
      entityId: E,
      pipelineKey: 'farmer_pumps',
      contact: { name: 'Target customer', phone: phone() },
      account: { type: 'farm' },
      site: { type: 'borewell', village: 'Phulera', pin: '303338' },
    });
    return lead.id;
  }
  const logCalls = (caller: Principal, opportunityId: string, n: number) =>
    asMigrator(async (m) => {
      for (let i = 0; i < n; i += 1) {
        await m`insert into calls (id, entity_id, opportunity_id, caller_id, direction, number_series, disposition_id, attempt_no, started_at)
          values (${newId()}, ${E}, ${opportunityId}, ${caller.id}, 'outbound', 'manual', ${outcome}, 1, ${NOW})`;
      }
    });

  beforeAll(async () => {
    const make = async (team: string, name: string) => {
      const user = await createTestUser(
        [{ entityId: E, roleKey: 'tele_caller_cc', teamId: team }],
        {
          name,
        },
      );
      return createTestPrincipal('tele_caller_cc', [E], { id: user.id, teamId: team });
    };
    progressCaller = await make(teamA, 'Progress Caller');
    colleague = await make(teamA, 'Progress Colleague');
    leadId = await leadOf(progressCaller);
    colleagueLead = await leadOf(colleague);
    await logCalls(progressCaller, leadId, 3);
    await logCalls(colleague, colleagueLead, 5);
    await run(leadA, setTarget, input(progressCaller, { value: 6 }));
    await run(leadA, setTarget, input(colleague, { value: 5 }));
    await run(leadA, setTarget, input(teamA, { scope: 'team', value: 40 }));
  });

  it('a caller sees their own count against their target', async () => {
    const [mine] = await asPrincipal(progressCaller, (ctx) => myProgress(ctx, {}, NOW));
    const day = mine?.periods.find((p) => p.period === 'day');
    expect(day).toMatchObject({ startsOn: STARTS.day });
    expect(day?.metrics.find((m) => m.metric === 'calls')).toEqual({
      metric: 'calls',
      target: 6,
      actual: 3,
      fraction: 0.5,
    });
  });

  it('still counts a caller’s calls on a lead they no longer own, which they cannot read', async () => {
    await asMigrator(
      (m) => m`update opportunities set owner_id = ${colleague.id} where id = ${leadId}`,
    );
    const rows = await asPrincipal(progressCaller, async ({ tx }) =>
      tx.execute(sql`select id from opportunities where id = ${leadId}`),
    );
    expect(rows as unknown as unknown[]).toHaveLength(0);
    const [mine] = await asPrincipal(progressCaller, (ctx) => myProgress(ctx, {}, NOW));
    expect(
      mine?.periods.find((p) => p.period === 'day')?.metrics.find((m) => m.metric === 'calls')
        ?.actual,
    ).toBe(3);
    const [home] = await asPrincipal(progressCaller, (ctx) => homeCaller(ctx, NOW));
    expect(home?.callsToday).toBe(3);
  });

  it('shows a team lead the team and its callers, ranked, and no other team’s', async () => {
    const [team] = await asPrincipal(leadA, (ctx) => teamProgress(ctx, { period: 'day' }, NOW));
    expect(team).toMatchObject({
      teamId: teamA,
      teamName: expect.stringMatching(/^target team A /) as unknown,
      metric: 'calls',
    });
    const names = team?.leaderboard.map((r) => r.callerName) ?? [];
    expect(names).toContain('Progress Caller');
    expect(names).toContain('Progress Colleague');
    expect(names).not.toContain('Target Caller B');
    // Ranked by calls, highest first: the colleague's 5 before the caller's 3.
    expect(names.indexOf('Progress Colleague')).toBeLessThan(names.indexOf('Progress Caller'));
    const calls = team?.team.find((m) => m.metric === 'calls');
    expect(calls?.target).toBe(40);
    expect(calls?.actual).toBeGreaterThanOrEqual(8);
    const row = team?.leaderboard.find((r) => r.callerName === 'Progress Caller');
    expect(row?.metrics.find((m) => m.metric === 'calls')).toMatchObject({ target: 6, actual: 3 });
  });

  it('shows team lead B only their own team', async () => {
    const [team] = await asPrincipal(leadB, (ctx) => teamProgress(ctx, { period: 'day' }, NOW));
    expect(team?.teamId).toBe(teamB);
    // The team lead logs calls too, so they are on their own board.
    expect(team?.leaderboard.map((r) => r.callerName)).toEqual([
      'Target Caller B',
      'Target Lead B',
    ]);
  });

  it('refuses the team view to a caller and to Accounts', async () => {
    for (const who of [progressCaller, accountsUser]) {
      await expect(asPrincipal(who, (ctx) => teamProgress(ctx, {}, NOW))).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
  });

  it('lists for the Targets page the team lead’s own team and callers, the GM’s every team', async () => {
    const lead = await asPrincipal(leadA, (ctx) => targetsScreen(ctx, { entityId: E }, NOW));
    expect(lead.subjects.filter((s) => s.scope === 'team').map((s) => s.id)).toEqual([teamA]);
    const names = lead.subjects.filter((s) => s.scope === 'caller').map((s) => s.name);
    expect(names).toContain('Progress Caller');
    expect(names).not.toContain('Target Caller B');
    expect(lead.current.find((t) => t.subjectId === progressCaller.id)).toMatchObject({
      metric: 'calls',
      value: 6,
      period: 'day',
    });
    expect(lead.history[0]?.setByName).toBeTruthy();
    expect(lead.periodStarts).toEqual(STARTS);
    expect(lead.nextStarts.day > STARTS.day).toBe(true);
    expect(lead.nextStarts.week > STARTS.week).toBe(true);
    expect(lead.nextStarts.month > STARTS.month).toBe(true);

    const manager = await asPrincipal(gm, (ctx) => targetsScreen(ctx, { entityId: E }, NOW));
    const teams = manager.subjects.filter((s) => s.scope === 'team').map((s) => s.id);
    expect(teams).toEqual(expect.arrayContaining([teamA, teamB]));
    expect(manager.subjects.map((s) => s.name)).toContain('Target Caller B');
  });

  it('refuses the Targets page for another company and for a caller', async () => {
    await expect(
      asPrincipal(leadA, (ctx) => targetsScreen(ctx, { entityId: 1 }, NOW)),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      asPrincipal(progressCaller, (ctx) => targetsScreen(ctx, { entityId: E }, NOW)),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('a caller who moves to another team', () => {
  let mover: Principal;

  beforeAll(async () => {
    const user = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc', teamId: teamA }], {
      name: 'Target Mover',
    });
    mover = await createTestPrincipal('tele_caller_cc', [E], { id: user.id, teamId: teamA });
    await run(leadA, setTarget, input(mover, { value: 33 }));
    await asMigrator(
      (m) => m`update user_entity_roles set team_id = ${teamB} where user_id = ${mover.id}`,
    );
  });

  const targetOf = (
    rows: readonly { callerName: string; metrics: { target: number | null }[] }[],
  ) => rows.find((r) => r.callerName === 'Target Mover')?.metrics[0]?.target;

  it('shows on the new team lead’s leaderboard and Targets page with their target', async () => {
    const [team] = await asPrincipal(leadB, (ctx) => teamProgress(ctx, { period: 'day' }, NOW));
    expect(targetOf(team?.leaderboard ?? [])).toBe(33);
    const screen = await asPrincipal(leadB, (ctx) => targetsScreen(ctx, { entityId: E }, NOW));
    expect(screen.current.find((t) => t.subjectId === mover.id)).toMatchObject({ value: 33 });
    const [mine] = await asPrincipal(mover, (ctx) => myProgress(ctx, {}, NOW));
    expect(mine?.periods.find((p) => p.period === 'day')?.metrics[0]?.target).toBe(33);
  });

  it('is no longer read by the old team lead', async () => {
    const [team] = await asPrincipal(leadA, (ctx) => teamProgress(ctx, { period: 'day' }, NOW));
    expect(team?.leaderboard.map((r) => r.callerName)).not.toContain('Target Mover');
    const screen = await asPrincipal(leadA, (ctx) => targetsScreen(ctx, { entityId: E }, NOW));
    expect(screen.current.find((t) => t.subjectId === mover.id)).toBeUndefined();
    expect(screen.history.find((t) => t.subjectId === mover.id)).toBeUndefined();
  });

  it('is set from now on by the new team lead alone', async () => {
    await expect(run(leadB, setTarget, input(mover, { value: 12 }))).resolves.toMatchObject({
      teamId: teamB,
    });
    expect(await failure(leadA, input(mover))).toMatchObject({ reason: 'target_other_team' });
  });
});

describe('a target is set only for an active person who logs calls', () => {
  it('refuses an offboarded person and a person who does not log calls', async () => {
    const gone = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc', teamId: teamA }], {
      name: 'Target Gone',
      status: 'offboarded',
    });
    expect(await failure(leadA, input(gone.id))).toMatchObject({
      reason: 'target_subject_missing',
    });
    const store = await createTestUser(
      [{ entityId: E, roleKey: 'field_engineer', teamId: teamA }],
      {
        name: 'Target Field',
      },
    );
    expect(await failure(leadA, input(store.id))).toMatchObject({
      reason: 'target_subject_missing',
    });
    expect(await failure(exec, input(store.id))).toMatchObject({
      reason: 'target_subject_missing',
    });
  });
});

describe('a person with a different role in each company', () => {
  it('acts as a team lead where they are one, though All companies drops the grant', async () => {
    const otherTeam = await createTestTeam(1, 'target team elsewhere');
    const user = await createTestUser(
      [
        { entityId: E, roleKey: 'sales_team_lead', teamId: teamA },
        { entityId: 1, roleKey: 'tele_caller_cc', teamId: otherTeam },
      ],
      { name: 'Target Mixed' },
    );
    const outcomeOf = resolvePrincipalFromGrants(user.id, await loadUserGrants(user.id));
    if (outcomeOf.kind !== 'principal') throw new Error(`not a principal: ${outcomeOf.kind}`);
    const { principal: everywhere, access } = outcomeOf;
    expect(hasGrant(everywhere.permissions, 'sales.targets.write', 'team')).toBe(false);

    const here = principalForEntity(everywhere, access, E);
    if (!here) throw new Error('no role in the company');
    expect(here.entityIds).toEqual([E]);
    expect(hasGrant(here.permissions, 'sales.targets.write', 'team')).toBe(true);
    const [team] = await asPrincipal(here, (ctx) =>
      teamProgress(ctx, { entityId: E, period: 'day' }, NOW),
    );
    expect(team).toMatchObject({ teamId: teamA });

    // In the other company they are a caller: no team view there.
    const there = principalForEntity(everywhere, access, 1);
    if (!there) throw new Error('no role in the company');
    expect(hasGrant(there.permissions, 'sales.targets.write', 'team')).toBe(false);
    expect(principalForEntity(everywhere, access, 3)).toBeUndefined();
  });
});

// docs/runs/phase7/vs-insight.md point 9: the page as one grid, for a company none of whose
// holidays or shifts another test here reads.
describe('the grid of the Targets page', () => {
  // The 20th, so a month has working days gone and to come, and last month is a whole one.
  const AT = new Date('2031-05-20T09:00:00+05:30');
  const APRIL = '2031-04-01';
  const MAY = '2031-05-01';
  let team: string;
  let teamName: string;
  let lead: Principal;
  let ahead: Principal;
  let slow: Principal;
  let elsewhere: string;

  const grid = (who: Principal, extra: Record<string, unknown> = {}) =>
    asPrincipal(who, (ctx) => targetsGrid(ctx, { entityId: E, ...extra }, AT));
  const cell = (dto: TargetsGridDto, id: string, metric = 'calls') =>
    dto.rows.find((r) => r.id === id)?.cells.find((c) => c.metric === metric);

  beforeAll(async () => {
    team = await createTestTeam(E, 'grid team');
    [{ name: teamName }] = await asMigrator(
      (m) => m<[{ name: string }]>`select name from teams where id = ${team}`,
    );
    const make = async (role: Parameters<typeof principalFor>[0], name: string) => {
      const user = await createTestUser([{ entityId: E, roleKey: role, teamId: team }], { name });
      return createTestPrincipal(role, [E], { id: user.id, teamId: team });
    };
    lead = await make('sales_team_lead', 'Grid Lead');
    ahead = await make('tele_caller_cc', 'Grid Ahead');
    slow = await make('tele_caller_cc', 'Grid Slow');
    elsewhere = await createTestTeam(E, 'grid team elsewhere');
    const month = (subject: Principal | string, startsOn: string, value: number) =>
      run(lead, setTarget, input(subject, { period: 'month', startsOn, value }), AT);
    await month(ahead, APRIL, 8);
    await month(ahead, MAY, 10);
    await month(slow, APRIL, 40);
    await run(
      lead,
      setTarget,
      input(team, { scope: 'team', period: 'month', startsOn: MAY, value: 50 }),
      AT,
    );
    const contact = await run<{ id: string }>(ahead, createLead, {
      entityId: E,
      pipelineKey: 'farmer_pumps',
      contact: { name: 'Grid customer', phone: testPhone() },
      account: { type: 'farm' },
      site: { type: 'borewell', village: 'Phulera', pin: '303338' },
    });
    await asMigrator(async (m) => {
      for (const [caller, on, n] of [
        [ahead, '2031-05-10', 9],
        [slow, '2031-05-12', 2],
        // April's calls are no part of May.
        [slow, '2031-04-30', 5],
      ] as const) {
        for (let i = 0; i < n; i += 1) {
          await m`insert into calls (id, entity_id, opportunity_id, caller_id, direction, number_series, disposition_id, attempt_no, started_at)
            values (${newId()}, ${E}, ${contact.id}, ${caller.id}, 'outbound', 'manual', ${outcome}, 1, ${`${on}T12:00:00+05:30`})`;
        }
      }
    });
  });

  it('gives each person and team their target, what was done, and what stood last month', async () => {
    const dto = await grid(lead);
    expect(dto).toMatchObject({
      entityId: E,
      period: 'month',
      startsOn: MAY,
      endsOn: '2031-05-31',
      lastStartsOn: APRIL,
      truncated: false,
    });
    expect(dto.rows.map((r) => [r.scope, r.name])).toEqual([
      ['team', teamName],
      ['caller', 'Grid Ahead'],
      ['caller', 'Grid Lead'],
      ['caller', 'Grid Slow'],
    ]);
    expect(
      dto.rows.every((r) => r.cells.map((c) => c.metric).join() === 'calls,qualified,orders,kw'),
    ).toBe(true);
    // Nine of ten is past the 19 days of 31 gone by yesterday; two of 40, carried over from April, is not.
    expect(cell(dto, ahead.id)).toEqual({
      metric: 'calls',
      target: 10,
      actual: 9,
      fraction: 0.9,
      behind: false,
      lastTarget: 8,
    });
    expect(cell(dto, slow.id)).toEqual({
      metric: 'calls',
      target: 40,
      actual: 2,
      fraction: 0.05,
      behind: true,
      lastTarget: 40,
    });
    // The team's figure is its callers' together, and it had no target last month.
    expect(cell(dto, team)).toMatchObject({
      target: 50,
      actual: 11,
      behind: true,
      lastTarget: null,
    });
    expect(cell(dto, lead.id)).toMatchObject({
      target: null,
      actual: 0,
      fraction: null,
      behind: false,
    });
    expect(dto.history[0]).toMatchObject({ setByName: 'Grid Lead' });
    // Each change with what it replaced: May's 10 for April's 8, and the first ones nothing.
    expect(dto.history.map((h) => [h.subjectName, h.startsOn, h.was, h.value]).sort()).toEqual([
      ['Grid Ahead', APRIL, null, 8],
      ['Grid Ahead', MAY, 8, 10],
      ['Grid Slow', APRIL, null, 40],
      [teamName, MAY, null, 50],
    ]);
  });

  it('agrees with the leaderboard on every figure', async () => {
    const dto = await grid(lead);
    const [progress] = await asPrincipal(lead, (ctx) => teamProgress(ctx, { period: 'month' }, AT));
    for (const row of progress?.leaderboard ?? []) {
      for (const m of row.metrics) {
        expect(cell(dto, row.callerId, m.metric), row.callerName).toMatchObject(m);
      }
    }
    for (const m of progress?.team ?? []) expect(cell(dto, team, m.metric)).toMatchObject(m);
  });

  it('counts the calendar days until the company records a holiday or a day off, then the working days', async () => {
    // Other files leave shifts in this company, so the days off are set inside one transaction,
    // by an Executive of every company, and nothing of it is kept.
    const everywhere = await createTestPrincipal('executive', [1, 2, 3, 4], { id: exec.id });
    const undone = new Error('undone');
    const seen: TargetsGridDto['gone'][] = [];
    await expect(
      asPrincipal(everywhere, async (ctx) => {
        const gone = async () => {
          seen.push((await targetsGrid(ctx, { entityId: E }, AT)).gone);
        };
        const by = everywhere.id;
        const holiday = (entityId: number | null, on: string, name: string) =>
          ctx.tx
            .execute(sql`insert into holidays (id, entity_id, on_date, name, created_by, updated_by)
            values (${newId()}, ${entityId}, ${on}, ${name}, ${by}, ${by})`);
        await ctx.tx.execute(sql`update shifts set archived_at = now(), updated_by = ${by}
          where archived_at is null`);
        // Another company's holiday is not theirs.
        await holiday(1, '2031-05-13', 'Another company');
        await gone();
        await ctx.tx.execute(sql`
          insert into shifts (id, entity_id, name, start_time, end_time, lunch_min, grace_min,
                              weekly_off_days, created_by, updated_by)
          values (${newId()}, ${E}, 'Grid day', '09:00', '18:00', 30, 10, '{7}', ${by}, ${by}),
                 (${newId()}, ${E}, 'Grid late', '12:00', '21:00', 30, 10, '{1,7}', ${by}, ${by}),
                 (${newId()}, 1, 'Grid elsewhere', '09:00', '18:00', 30, 10, '{}', ${by}, ${by})`);
        // A holiday of the group and one of the company.
        await holiday(null, '2031-05-01', 'Labour Day');
        await holiday(E, '2031-05-26', 'Company day');
        await gone();
        throw undone;
      }),
    ).rejects.toBe(undone);
    // May 2031 has Sundays on 4, 11, 18 and 25: 27 other days, less the two holidays.
    expect(seen).toEqual([
      { rule: 'calendar_days', byToday: 20 / 31, byYesterday: 19 / 31 },
      { rule: 'working_days', byToday: 16 / 25, byYesterday: 15 / 25 },
    ]);
  });

  it('says of nobody that they are behind today, nor in a period that has not begun', async () => {
    await run(lead, setTarget, input(slow, { startsOn: '2031-05-20', value: 30 }), AT);
    const day = await grid(lead, { period: 'day' });
    expect(day).toMatchObject({ startsOn: '2031-05-20', lastStartsOn: '2031-05-19', gone: null });
    expect(cell(day, slow.id)).toMatchObject({ target: 30, actual: 0, behind: false });
    const next = await grid(lead, { which: 'next' });
    expect(next).toMatchObject({ startsOn: '2031-06-01', lastStartsOn: MAY, gone: null });
    // What holds next month carries over, and this month's stands beside it.
    expect(cell(next, ahead.id)).toEqual({
      metric: 'calls',
      target: 10,
      actual: null,
      fraction: null,
      behind: false,
      lastTarget: 10,
    });
  });

  it('shows a lead their team only and a manager every team, and is refused to the rest', async () => {
    const mine = await grid(lead);
    expect(mine.rows.filter((r) => r.scope === 'team').map((r) => r.id)).toEqual([team]);
    expect(mine.history.every((h) => h.teamId === team)).toBe(true);
    const theirs = await grid(leadB);
    expect(theirs.rows.map((r) => r.id)).not.toContain(slow.id);
    for (const who of [gm, exec]) {
      const all = await grid(who);
      expect(all.rows.filter((r) => r.scope === 'team').map((r) => r.id)).toEqual(
        expect.arrayContaining([team, teamA, teamB, elsewhere]),
      );
      expect(cell(all, slow.id)).toEqual(cell(mine, slow.id));
      expect(cell(all, team)).toEqual(cell(mine, team));
    }
    for (const who of [slow, accountsUser]) {
      await expect(grid(who)).rejects.toMatchObject({ code: 'forbidden' });
    }
    await expect(grid(lead, { entityId: 1 })).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('counts each team for the days a caller was in it, as Home does, and the caller for all theirs', async () => {
    const before = await grid(lead);
    const user = await createTestUser([{ entityId: E, roleKey: 'tele_caller_cc', teamId: team }], {
      name: 'Grid Mover',
    });
    await writeTeamHistory(user.id, E, [
      { teamId: elsewhere, from: '2031-01-01T00:00:00+05:30' },
      { teamId: team, from: '2031-05-14T00:00:00+05:30' },
    ]);
    await asMigrator(async (m) => {
      const [on] = await m<{ id: string }[]>`
        select opportunity_id as id from calls where caller_id = ${slow.id} limit 1`;
      for (const day of ['05', '06', '07', '16']) {
        await m`insert into calls (id, entity_id, opportunity_id, caller_id, direction, number_series, disposition_id, attempt_no, started_at)
          values (${newId()}, ${E}, ${on?.id ?? ''}, ${user.id}, 'outbound', 'manual', ${outcome}, 1, ${`2031-05-${day}T12:00:00+05:30`})`;
      }
    });
    // The lead reads what was done in their team, which is the figure on their Home.
    const mine = await grid(lead);
    expect(cell(mine, user.id)?.actual).toBe(1);
    expect(cell(mine, team)?.actual).toBe((cell(before, team)?.actual ?? 0) + 1);
    const [home] = await asPrincipal(lead, (ctx) => teamProgress(ctx, { period: 'month' }, AT));
    expect(cell(mine, team)).toMatchObject(home?.team.find((m) => m.metric === 'calls') ?? {});
    // Whoever sets the company's targets reads the caller's whole month, and both teams.
    const all = await grid(gm);
    expect(cell(all, user.id)?.actual).toBe(4);
    expect(cell(all, team)).toEqual(cell(mine, team));
    expect(cell(all, elsewhere)?.actual).toBe(3);
  });
});
