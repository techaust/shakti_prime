// A team's figures by day at size (docs/05-database.md §6.1, PRD TEL-06):
// `pnpm --filter @shakti/domain exec tsx tests/spike/team-day-explain.ts`, on a local database of
// its own: it removes nothing it writes. In company 4 it makes 40 teams of 700 people who changed
// team five times in the year, 20,000 leads, 840,000 calls and 168,000 stage moves of 60 days and
// 21,000 orders, and then prints, for a day, a week and a month:
// - `EXPLAIN (ANALYZE, BUFFERS)` of app.team_actuals() as a team lead and as an Executive;
// - whether the reads took a table by an index or whole (a definer's plan shows no more than its own
//   line). The counts add up over the transactions before, so only "whole 0 times" is a finding;
//   activities is partitioned and is not counted here: read its plan with auto_explain;
// - the time of the whole teamProgress(), and of the counting by today's team that it replaces;
// - the time the trigger adds to a change of team.
// Local database only (prepareDatabase refuses any other host). Not part of CI.
import type { Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  PIPELINE_SEED,
  prepareDatabase,
  roleId,
  stageId,
  tierId,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { teamActualsSql, teamProgress } from '../../src/queries/sales/targets';
import { periodBounds, periodStartOn } from '../../src/sales/targets';

const E = 4;
const NOW = new Date();
const RUNS = 40;
const TABLES = ['calls', 'sales_orders', 'sizings', 'team_membership_changes'];
const PERIODS = ['day', 'week', 'month'] as const;

const say = (text: string) => process.stdout.write(`${text}\n`);

/** The middle and the slow end of the times, in milliseconds. */
function spread(times: readonly number[]): string {
  const sorted = [...times].sort((a, b) => a - b);
  const at = (share: number) => (sorted[Math.ceil(share * sorted.length) - 1] ?? 0).toFixed(1);
  return `p50 ${at(0.5)} ms, p95 ${at(0.95)} ms, longest ${at(1)} ms (${String(sorted.length)} runs)`;
}

async function timed(work: () => Promise<unknown>): Promise<number> {
  const from = performance.now();
  await work();
  return performance.now() - from;
}

async function fill(): Promise<{ team: string; lead: string; people: string[] }> {
  const pipeline = PIPELINE_SEED[0];
  if (!pipeline) throw new Error('no pipeline');
  return asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`create temp table spike_teams on commit drop as
        select g as n, app.new_uuid7() as id from generate_series(0, 39) g`;
      await tx`create temp table spike_people on commit drop as
        select g as n, app.new_uuid7() as id from generate_series(0, 699) g`;
      await tx`insert into teams (id, entity_id, name)
        select id, ${E}, 'EXPLM team ' || n || ' ' || id from spike_teams`;
      await tx`insert into principals (id, kind, display_name)
        select id, 'user', 'EXPLM person ' || n from spike_people`;
      await tx`insert into users (id, name, email, status)
        select id, 'EXPLM person ' || n, 'explm-' || id || '@shakti.test', 'active' from spike_people`;
      // The first 40 lead a team each; everybody is in the team their last change names.
      await tx`insert into user_entity_roles (id, user_id, entity_id, role_id, team_id)
        select app.new_uuid7(), p.id, ${E},
               case when p.n < 40 then ${roleId('sales_team_lead')}::uuid
                    else ${roleId('tele_caller_cc')}::uuid end, t.id
          from spike_people p join spike_teams t on t.n = p.n % 40`;
      await tx`insert into team_membership_changes (id, entity_id, user_id, team_id, from_at)
        select app.new_uuid7(), ${E}, p.id, t.id,
               case when c.n = 0 then '-infinity'::timestamptz
                    else now() - (5 - c.n) * interval '70 days'
                         - ((p.n * 37 + 5) % 60) * interval '1 day' - (p.n % 24) * interval '1 hour' end
          from spike_people p cross join generate_series(0, 5) as c(n)
          join spike_teams t on t.n = case when p.n < 40 then p.n
                                           else (p.n + (5 - c.n) * 7) % 40 end
         where c.n = 0 or p.n >= 40`;
      await tx`create temp table spike_leads on commit drop as
        select g as n, app.new_uuid7() as id, app.new_uuid7() as account from generate_series(0, 19999) g`;
      await tx`create index on spike_leads (n)`;
      await tx`create index on spike_people (n)`;
      await tx`analyze spike_leads`;
      await tx`analyze spike_people`;
      await tx`insert into accounts (id, type, name, created_by)
        select l.account, 'farm', 'EXPLM account ' || l.n, p.id
          from spike_leads l join spike_people p on p.n = l.n % 700`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        select app.new_uuid7(), l.account, ${E}, p.id, p.id
          from spike_leads l join spike_people p on p.n = l.n % 700`;
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, created_by)
        select l.id, ${E}, l.account, ${pipeline.id}, ${stageId(1, 1)}, p.id, p.id
          from spike_leads l join spike_people p on p.n = l.n % 700`;
      await tx`insert into sizings (id, entity_id, opportunity_id, kind, inputs_json, result_json,
                                    in_bounds, reasons_json, engine_version, created_by, created_at)
        select app.new_uuid7(), ${E}, l.id, 'rooftop', '{}'::jsonb,
               '{"rooftop":{"recommendedKwp":3.275}}'::jsonb, true, '[]'::jsonb, 'spike', p.id,
               now() - interval '100 days'
          from spike_leads l join spike_people p on p.n = l.n % 700`;
      // Each person in each of 60 days: 20 calls, four stage moves, and an order every second day.
      await tx`insert into calls (id, entity_id, opportunity_id, caller_id, direction, number_series,
                                  disposition_id, attempt_no, started_at)
        select app.new_uuid7(), ${E}, l.id, p.id, 'outbound', 'manual',
               (select id from call_dispositions where entity_id is null and segment is null
                 and archived_at is null order by position limit 1),
               1, now() - d.n * interval '1 day' - c.n * interval '20 minutes'
          from generate_series(0, 59) d(n) cross join generate_series(0, 19) c(n)
         cross join spike_people p
          join spike_leads l on l.n = (p.n + 700 * ((d.n * 20 + c.n) % 28))`;
      await tx`insert into activities (id, entity_id, opportunity_id, account_id, type,
                                       actor_principal_id, payload_json, created_at)
        select app.new_uuid7(), ${E}, l.id, l.account, 'stage_moved', p.id,
               jsonb_build_object('toStageKey', case when c.n < 2 then 'qualified' else 'quoted' end),
               now() - d.n * interval '1 day' - c.n * interval '1 hour'
          from generate_series(0, 59) d(n) cross join generate_series(0, 3) c(n)
         cross join spike_people p
          join spike_leads l on l.n = (p.n + 700 * ((d.n * 4 + c.n) % 28))`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id,
                  account_type, tier_id, place_of_supply_state, supply_kind, state, confirmed_at,
                  confirmed_by, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
        select x.id, ${E}, 'EXPLM/' || x.id, '2097-98', app.new_uuid7(), x.lead, x.account, 'farm',
               ${tierId('dealer')}::uuid, '08', 'intra', 'confirmed', x.at, x.person, 0, 0, 0, 0, 0, 0, 0, x.person
          from (select app.new_uuid7() as id, l.id as lead, l.account, p.id as person,
                       now() - d.n * interval '2 days' - interval '3 hours' as at
                  from generate_series(0, 29) d(n) cross join spike_people p
                  join spike_leads l on l.n = (p.n + 700 * (d.n % 28))) x`;
      const [team] = await tx<{ id: string }[]>`select id from spike_teams where n = 7`;
      const people = await tx<{ id: string }[]>`
        select id from spike_people where n % 40 = 7 order by n`;
      if (team === undefined || people[0] === undefined) throw new Error('nothing made');
      return { team: team.id, lead: people[0].id, people: people.map((p) => p.id) };
    }),
  );
}

/** The plan of one read, and how each table has been read until then. */
async function explain(label: string, who: Principal, query: ReturnType<typeof teamActualsSql>) {
  await asPrincipal(who, async ({ tx }) => {
    const plan = (await tx.execute(
      sql`explain (analyze, buffers, costs off) ${query}`,
    )) as unknown as Record<string, string>[];
    say(`\n=== ${label} ===\n${plan.map((r) => Object.values(r)[0]).join('\n')}`);
    const read = (await tx.execute(sql`
      select relname, seq_scan, seq_tup_read, idx_scan, idx_tup_fetch
        from pg_stat_xact_user_tables
       where relname in (${sql.join(
         TABLES.map((t) => sql`${t}`),
         sql`, `,
       )}) order by relname`)) as unknown as Record<string, unknown>[];
    for (const r of read) {
      say(
        `${String(r.relname)}: read whole ${String(r.seq_scan)} times (${String(r.seq_tup_read)} rows), ` +
          `by an index ${String(r.idx_scan)} times (${String(r.idx_tup_fetch)} rows)`,
      );
    }
  });
}

async function main() {
  await prepareDatabase();
  const made = await fill();
  await asMigrator((m) => m`analyze`);
  const lead = await createTestPrincipal('sales_team_lead', [E], {
    id: made.lead,
    teamId: made.team,
  });
  const exec = await createTestPrincipal('executive', [E]);

  for (const period of PERIODS) {
    const { from, to } = periodBounds(period, periodStartOn(period, NOW));
    const query = teamActualsSql(E, made.team, from, to);
    await explain(`app.team_actuals(), a ${period}, the team lead`, lead, query);
    await explain(`app.team_actuals(), a ${period}, the Executive`, exec, query);

    const whole: number[] = [];
    const definer: number[] = [];
    const before: number[] = [];
    for (let i = 0; i < RUNS; i += 1) {
      whole.push(
        await timed(() =>
          asPrincipal(lead, (ctx) => teamProgress(ctx, { entityId: E, period }, NOW)),
        ),
      );
      definer.push(await timed(() => asPrincipal(lead, ({ tx }) => tx.execute(query))));
    }
    await asMigrator(async (m) => {
      for (let i = 0; i < RUNS; i += 1) {
        before.push(
          await timed(
            () => m`select * from app.target_actuals_figures(${E}::smallint, ${from}, ${to},
                                                             ${made.people}::uuid[])`,
          ),
        );
      }
    });
    say(`\nteamProgress(), a ${period}: ${spread(whole)}`);
    say(`the team by day, a ${period}: ${spread(definer)}`);
    say(`the same count over the team of now, a ${period}: ${spread(before)}`);
  }

  // The trigger's own time, asked to run at once instead of as the transaction ends; rolled back.
  const [person] = made.people.slice(1);
  const times: number[] = [];
  await asMigrator((m) =>
    m
      .begin(async (tx) => {
        await tx`set constraints all immediate`;
        for (let i = 0; i < RUNS; i += 1) {
          const plan = await tx<Record<string, string>[]>`
            explain (analyze, costs off) update user_entity_roles
               set team_id = case when ${i % 2 === 0} then null else ${made.team}::uuid end
             where user_id = ${person ?? ''} and entity_id = ${E}`;
          const line = plan
            .map((r) => Object.values(r)[0])
            .find((l) => l?.includes('record_team_change'));
          if (i === 0) say(`\n${line ?? 'no trigger line'}`);
          times.push(Number(/time=([\d.]+)/.exec(line ?? '')?.[1] ?? NaN));
        }
        throw new Error('rolled back');
      })
      .catch((e: unknown) => {
        if (!(e instanceof Error) || e.message !== 'rolled back') throw e;
      }),
  );
  say(`the trigger, a change of team: ${spread(times)}`);
  await closeDb();
}

await main();
