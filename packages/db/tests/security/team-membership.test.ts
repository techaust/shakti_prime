import { newId, type Principal } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PIPELINE_SEED, stageId } from '../../seeds/pipelines';
import { tierId } from '../../seeds/price-tiers';
import {
  asMigrator,
  asPrincipal,
  asPrincipalOn,
  asReporter,
  closeDb,
  createTestTeam,
  createTestUser,
  principalFor,
  withoutContextOn,
  writeTeamHistory,
  type SweepPool,
  type TeamChange,
} from '../../src/testing/index';

// Who was in which team (docs/05-database.md §6.1): the record is written by its trigger alone and
// never changed, a team lead reads none of it, and app.team_actuals() answers a team's work to its
// team lead and to the company's managers alone. The teams of a company and "no team" add up to
// what app.target_actuals_figures() counts, person by person. The work is of June 2032.

afterAll(closeDb);

const E = 1;
const OTHER = 2;
const POOLS = ['app_user', 'app_reader'] as const satisfies readonly SweepPool[];
const FROM = '2032-06-01T00:00:00+05:30';
const TO = '2032-07-01T00:00:00+05:30';
const LONG_AGO = '2032-01-01T00:00:00+05:30';
const june = (day: number, time: string) => `2032-06-${String(day).padStart(2, '0')}T${time}+05:30`;

async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    return cause instanceof Error ? cause.message : String(cause);
  }
  throw new Error('expected the statement to fail');
}

interface Figures extends Record<string, unknown> {
  subject_id: string;
  calls_n: number;
  qualified_n: number;
  orders_n: number;
  kw: string;
}

const teamActuals = (team: string | null, entity = E, from = FROM, to = TO): SQL => sql`
  select subject_id, calls_n, qualified_n, orders_n, round(kw_n, 2)::text as kw, joined_at, left_at
    from app.team_actuals(${entity}::smallint, ${team}::uuid, ${from}::timestamptz,
                          ${to}::timestamptz)`;

const rows = async <T = Record<string, unknown>>(who: Principal, query: SQL): Promise<T[]> =>
  asPrincipal(who, async ({ tx }) => (await tx.execute(query)) as unknown as T[]);

let teamA: string;
let teamB: string;
let archived: string;
let otherTeam: string;
/** In A until noon of the 10th, then in B. */
let mover: Principal;
/** In a team archived since, then in none. */
let past: Principal;
/** In A, in B and in A again on one day, and in a team of the other company throughout. */
let both: Principal;
let leadA: Principal;
let leadB: Principal;
let gm: Principal;
let exec: Principal;

async function person(
  roleKey: 'tele_caller_cc' | 'sales_team_lead',
  histories: Record<number, TeamChange[]>,
): Promise<Principal> {
  const last = (entity: number) => histories[entity]?.at(-1)?.teamId ?? undefined;
  const entities = Object.keys(histories).map(Number);
  const user = await createTestUser(
    entities.map((entityId) => {
      const teamId = last(entityId);
      return { entityId, roleKey, ...(teamId === undefined ? {} : { teamId }) };
    }),
  );
  for (const entityId of entities) {
    await writeTeamHistory(user.id, entityId, histories[entityId] ?? []);
  }
  const teamId = last(E);
  return principalFor(roleKey, [E], {
    id: user.id,
    ...(teamId === undefined ? {} : { teamId }),
  });
}

beforeAll(async () => {
  teamA = await createTestTeam(E, 'membership team A');
  teamB = await createTestTeam(E, 'membership team B');
  archived = await createTestTeam(E, 'membership team archived');
  otherTeam = await createTestTeam(OTHER, 'membership team other');
  mover = await person('tele_caller_cc', {
    [E]: [
      { teamId: teamA, from: LONG_AGO },
      { teamId: teamB, from: june(10, '12:00:00') },
    ],
  });
  past = await person('tele_caller_cc', {
    [E]: [
      { teamId: archived, from: '-infinity' },
      { teamId: null, from: june(20, '12:00:00') },
    ],
  });
  both = await person('tele_caller_cc', {
    [E]: [
      { teamId: teamA, from: LONG_AGO },
      { teamId: teamB, from: june(10, '11:00:00') },
      { teamId: teamA, from: june(10, '15:00:00') },
    ],
    [OTHER]: [{ teamId: otherTeam, from: LONG_AGO }],
  });
  await asMigrator((m) => m`update teams set archived_at = now() where id = ${archived}`);
  leadA = await person('sales_team_lead', { [E]: [{ teamId: teamA, from: LONG_AGO }] });
  leadB = await person('sales_team_lead', { [E]: [{ teamId: teamB, from: LONG_AGO }] });
  gm = principalFor('general_manager', [E]);
  exec = principalFor('executive', [E]);

  const pipeline = PIPELINE_SEED[0];
  if (!pipeline) throw new Error('pipeline seed missing');
  await asMigrator(async (m) => {
    const [outcome] = await m<{ id: string }[]>`select id from call_dispositions
      where entity_id is null and segment is null and archived_at is null order by position limit 1`;
    if (!outcome) throw new Error('no call outcome seeded');
    const lead = async (entity: number) => {
      const [id, account] = [newId(), newId()];
      await m`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', 'Membership customer', ${mover.id})`;
      await m`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${account}, ${entity}, ${mover.id}, ${mover.id})`;
      await m`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, created_by)
        values (${id}, ${entity}, ${account}, ${pipeline.id}, ${stageId(1, 1)}, ${mover.id}, ${mover.id})`;
      await m`insert into sizings (id, entity_id, opportunity_id, kind, inputs_json, result_json, in_bounds, reasons_json, engine_version, created_by, created_at)
        values (${newId()}, ${entity}, ${id}, 'rooftop', '{}'::jsonb,
                ${m.json({ rooftop: { recommendedKwp: 2.345 } })}, true, '[]'::jsonb, 'test', ${mover.id}, ${LONG_AGO})`;
      return { id, account };
    };
    const [one, two] = [await lead(E), await lead(E)];
    const abroad = await lead(OTHER);
    const call = (who: Principal, at: string, on = one, entity = E) =>
      m`insert into calls (id, entity_id, opportunity_id, caller_id, direction, number_series, disposition_id, attempt_no, started_at)
        values (${newId()}, ${entity}, ${on.id}, ${who.id}, 'outbound', 'manual', ${outcome.id}, 1, ${at})`;
    const qualify = (who: Principal, at: string, on = one) =>
      m`insert into activities (id, entity_id, opportunity_id, account_id, type, actor_principal_id, payload_json, created_at)
        values (${newId()}, ${E}, ${on.id}, ${on.account}, 'stage_moved', ${who.id}, ${m.json({ toStageKey: 'qualified' })}, ${at})`;
    const order = (who: Principal, at: string, on = one, state = 'confirmed') =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, account_type, tier_id,
                    place_of_supply_state, supply_kind, state, cancel_reason, confirmed_at, confirmed_by,
                    subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
          values (${newId()}, ${E}, ${`TMC/${newId()}`}, '2099-00', ${newId()}, ${on.id}, ${on.account}, 'farm',
                  ${tierId('dealer')}, '08', 'intra', ${state}, ${state === 'cancelled' ? 'test' : null}, ${at}, ${who.id},
                  0, 0, 0, 0, 0, 0, 0, ${who.id})`;
      });

    // The mover: two calls in A, one in B; a lead qualified in both; an order of one lead in each
    // team (its kW counts on the first), another lead's in B, and a cancelled one.
    await call(mover, june(3, '10:00:00'));
    await call(mover, june(10, '11:59:59'));
    await call(mover, june(10, '12:00:00'));
    await qualify(mover, june(4, '10:00:00'));
    await qualify(mover, june(12, '10:00:00'));
    await qualify(mover, june(13, '10:00:00'), two);
    await order(mover, june(5, '10:00:00'));
    await order(mover, june(15, '10:00:00'));
    await order(mover, june(16, '10:00:00'), two);
    await order(mover, june(6, '10:00:00'), two, 'cancelled');
    // Of the archived team, then of none.
    await call(past, june(2, '10:00:00'));
    await call(past, june(25, '10:00:00'));
    // Three stays in a day, and a day in the other company.
    await call(both, june(10, '10:00:00'));
    await call(both, june(10, '12:00:00'));
    await call(both, june(10, '16:00:00'));
    await call(both, june(10, '12:30:00'), abroad, OTHER);
  });
});

describe('the record of who was in which team', () => {
  it('is never changed, not even by the owner of the table', async () => {
    for (const change of [
      (m: Parameters<Parameters<typeof asMigrator>[0]>[0]) =>
        m`update team_membership_changes set team_id = null where user_id = ${mover.id}`,
      (m: Parameters<Parameters<typeof asMigrator>[0]>[0]) =>
        m`delete from team_membership_changes where user_id = ${mover.id}`,
    ]) {
      expect(await failure(asMigrator((m) => change(m)))).toMatch(/append-only/);
    }
  });

  it('is written by no request role, an Executive included', async () => {
    for (const query of [
      sql`insert into team_membership_changes (id, entity_id, user_id, team_id, from_at)
          values (${newId()}, ${E}, ${mover.id}, ${teamA}, now())`,
      sql`update team_membership_changes set team_id = null where user_id = ${mover.id}`,
      sql`delete from team_membership_changes where user_id = ${mover.id}`,
    ]) {
      expect(await failure(rows(exec, query))).toBe(
        'permission denied for table team_membership_changes',
      );
    }
  });

  it('is read by an Executive of the company alone: no team lead, no GM, not the person', async () => {
    const read = sql`select id from team_membership_changes where user_id = ${both.id}`;
    // Three of company 1 and one of company 2, each in a request of its company.
    expect(await rows(exec, read)).toHaveLength(3);
    expect(await rows(principalFor('executive', [OTHER]), read)).toHaveLength(1);
    for (const who of [leadA, leadB, gm, both, principalFor('agent:copilot', [E])]) {
      expect({ who: who.roleKey, rows: await rows(who, read) }).toEqual({
        who: who.roleKey,
        rows: [],
      });
    }
    for (const pool of POOLS) expect(await withoutContextOn(pool, read)).toEqual([]);
  });

  it('has one writer, and no request role may run it', async () => {
    const may = await asMigrator(
      (m) => m<{ role: string; may: boolean }[]>`
        select r.role, has_function_privilege(r.role, 'app.record_team_change()', 'execute') as may
          from unnest(array['app_user', 'app_reader', 'readonly_reporter']) as r(role)`,
    );
    expect(may.map((r) => [r.role, r.may])).toEqual([
      ['app_user', false],
      ['app_reader', false],
      ['readonly_reporter', false],
    ]);
  });
});

describe('app.team_actuals()', () => {
  const of = (list: Figures[], who: Principal) => list.find((r) => r.subject_id === who.id);

  it('answers a team lead for the work done in their team, the old team and the new one apart', async () => {
    const a = await rows<Figures>(leadA, teamActuals(teamA));
    expect(of(a, mover)).toMatchObject({
      calls_n: 2,
      qualified_n: 1,
      orders_n: 1,
      kw: '2.35',
      joined_at: null,
    });
    const b = await rows<Figures>(leadB, teamActuals(teamB));
    // The lead qualified again is the old team's, and so is its kW; the other lead's is new here.
    expect(of(b, mover)).toMatchObject({
      calls_n: 1,
      qualified_n: 1,
      orders_n: 2,
      kw: '2.35',
      left_at: null,
    });
    expect(of(a, both)?.calls_n).toBe(2);
    expect(of(b, both)?.calls_n).toBe(1);
    // Nobody who was never in the team is named.
    expect(a.map((r) => r.subject_id).sort()).toEqual([mover.id, both.id, leadA.id].sort());
  });

  it('gives the new team lead nothing of the days before, and the old one nothing after', async () => {
    const before = [june(1, '00:00:00'), june(10, '12:00:00')] as const;
    const after = [june(11, '00:00:00'), TO] as const;
    const inB = await rows<Figures>(leadB, teamActuals(teamB, E, ...before));
    expect(of(inB, mover)).toBeUndefined();
    const inA = await rows<Figures>(leadA, teamActuals(teamA, E, ...after));
    expect(of(inA, mover)).toBeUndefined();
  });

  it('keeps the figures of a team archived since, for an Executive or a General Manager', async () => {
    for (const who of [exec, gm]) {
      const [row, ...more] = await rows<Figures>(who, teamActuals(archived));
      expect(more).toEqual([]);
      expect(row).toMatchObject({ subject_id: past.id, calls_n: 1, joined_at: null });
      expect(new Date(String(row?.left_at)).toISOString()).toBe('2032-06-20T06:30:00.000Z');
    }
  });

  it('refuses every other reader, on both pools', async () => {
    const agent = principalFor('agent:copilot', [E], { id: leadA.id, teamId: teamA });
    const job = principalFor('system:workers', [E], { id: leadA.id });
    const caller = principalFor('tele_caller_cc', [E], { id: mover.id, teamId: teamA });
    const storekeeper = principalFor('accounts', [E], { teamId: teamA });
    const noTeam = principalFor('sales_team_lead', [E]);
    const outside = 'the company is outside the request';
    const notTheirs = /^a team's figures are answered to its team lead/;
    for (const pool of POOLS) {
      const ask = (who: Principal, team: string | null, entity = E) =>
        failure(asPrincipalOn(who, pool, async ({ tx }) => tx.execute(teamActuals(team, entity))));
      expect(await ask(agent, teamA)).toBe(outside);
      expect(await ask(job, teamA)).toBe(outside);
      expect(await ask(leadA, teamA, OTHER)).toBe(outside);
      expect(await ask(exec, otherTeam, OTHER)).toBe(outside);
      expect(await failure(withoutContextOn(pool, teamActuals(teamA)))).toBe(outside);
      for (const [who, team] of [
        [caller, teamA],
        [storekeeper, teamA],
        [leadB, teamA],
        [leadA, archived],
        [leadA, null],
        [noTeam, teamA],
        [noTeam, null],
        // The manager's own reach: no empty team, no team of another company, none that is not.
        [exec, null],
        [exec, otherTeam],
        [exec, newId()],
      ] as const) {
        expect(await ask(who, team)).toMatch(notTheirs);
      }
    }
  });

  it('is not callable by the reporting role, and its two helpers by no request role', async () => {
    const stays = sql`select * from app.team_stays(1::smallint, now(), now())`;
    const figures = sql`select * from app.team_actuals_figures(1::smallint, null, now(), now())`;
    for (const pool of POOLS) {
      const ask = (query: SQL) =>
        failure(asPrincipalOn(exec, pool, async ({ tx }) => tx.execute(query)));
      expect(await ask(stays)).toBe('permission denied for function team_stays');
      expect(await ask(figures)).toBe('permission denied for function team_actuals_figures');
    }
    await asReporter(async (reporter) => {
      const said = [
        await failure(reporter`select * from app.team_stays(1::smallint, now(), now())`),
        await failure(
          reporter`select * from app.team_actuals_figures(1::smallint, null, now(), now())`,
        ),
        await failure(reporter`select * from app.team_actuals(1::smallint, null, now(), now())`),
      ];
      expect(said).toEqual([
        'permission denied for function team_stays',
        'permission denied for function team_actuals_figures',
        'permission denied for function team_actuals',
      ]);
    });
  });
});

describe('every team and "no team" add up to what each person did', () => {
  /** Each person's parts added up, beside their own figures; `off` holds those that differ. */
  const compared = (entity: number, from: string, to: string) =>
    asMigrator(async (m) => {
      const found = await m<(Figures & { whole: string; parts: string })[]>`
        with people as (select distinct user_id from team_membership_changes where entity_id = ${entity}),
        w as materialized (
          select * from app.target_actuals_figures(${entity}::smallint, ${from}::timestamptz, ${to}::timestamptz,
                                                   (select array_agg(user_id) from people))),
        -- The teams, and no team, of the people compared: the suites leave thousands without a figure.
        kinds as (select distinct team_id from team_membership_changes
                   where entity_id = ${entity} and user_id in (select subject_id from w)),
        parts as (
          select f.subject_id, sum(f.calls_n)::int as calls_n, sum(f.qualified_n)::int as qualified_n,
                 sum(f.orders_n)::int as orders_n, round(sum(f.kw_n), 2) as kw_n
            from kinds k
           cross join lateral app.team_actuals_figures(${entity}::smallint, k.team_id,
                                                       ${from}::timestamptz, ${to}::timestamptz) f
           group by f.subject_id)
        select w.subject_id, w.calls_n, w.qualified_n, w.orders_n, w.kw_n::text as kw,
               jsonb_build_array(w.calls_n, w.qualified_n, w.orders_n, w.kw_n)::text as whole,
               jsonb_build_array(p.calls_n, p.qualified_n, p.orders_n, p.kw_n)::text as parts
          from w
          left join parts p on p.subject_id = w.subject_id`;
      return { all: found, off: found.filter((r) => r.whole !== r.parts) };
    });

  // One test for each stretch of time: the last of each company grows with the database.
  it.each([
    ['the day of a change', E, june(10, '00:00:00'), june(11, '00:00:00')],
    ['a month with several', E, FROM, TO],
    ['a year', E, '2032-01-01T00:00:00+05:30', '2033-01-01T00:00:00+05:30'],
    // Everything the database holds, whichever suite made it.
    ['all time', E, '2020-01-01T00:00:00+05:30', '2040-01-01T00:00:00+05:30'],
    ['a month in the other company', OTHER, FROM, TO],
    [
      'all time in the other company',
      OTHER,
      '2020-01-01T00:00:00+05:30',
      '2040-01-01T00:00:00+05:30',
    ],
  ] as const)('for %s', async (_, entity, from, to) => {
    const { all, off } = await compared(entity, from, to);
    expect(all.length).toBeGreaterThan(0);
    expect({ entity, from, off }).toEqual({ entity, from, off: [] });
  });

  it('and the month holds the work this file wrote', async () => {
    const { all } = await compared(E, FROM, TO);
    const own = (who: Principal) => all.find((r) => r.subject_id === who.id);
    expect(own(mover)).toMatchObject({ calls_n: 3, qualified_n: 2, orders_n: 3, kw: '4.69' });
    expect(own(past)?.calls_n).toBe(2);
    expect(own(both)?.calls_n).toBe(3);
  });
});
