// HR3 incentive plans (docs/03-roadmap-appendix/phase5.md §8.3):
// `pnpm --filter @shakti/domain exec tsx tests/spike/incentives-explain.ts`.
// Fills the local database with 2,000 made-up people holding the Lead Converter's role in company 2
// (names under `EHR `), one rule of 1990 and twelve closed months of 1990, each person with one
// earned calls accrual a month, half of them released (24,000 accruals, 12,000 releases), then
// prints `EXPLAIN (ANALYZE, BUFFERS)` under the policies of: the month's payees for HR
// (`listIncentiveMonth`'s page of payees and their accruals), a person's own month and statement,
// and, as the table owner, the close's reads (the rules in force, the people holding a rule's role
// with their monthly targets as they stood at the month's end, R1's calls and orders by person, the
// daily close's earliest partner month and a payee's ledger check). Removes what it made at the end.
// Local database only (prepareDatabase refuses any other host). Not part of CI.
import type { Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  clearTeamChanges,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
  principalFor,
} from '@shakti/db/testing';
import { fileURLToPath } from 'node:url';
import { sql, type SQL } from 'drizzle-orm';
import { monthAccrualsSql } from '../../src/queries/hr/incentives';

const PEOPLE = 2_000;
const NAME = 'EHR ';
const E = 2;
const MONTH = '1990-06';

function print(label: string, rows: Record<string, string>[]): void {
  process.stdout.write(`\n=== ${label} ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`);
}

async function explain(label: string, who: Principal, query: SQL): Promise<void> {
  await asPrincipal(who, async (ctx) => {
    print(
      label,
      (await ctx.tx.execute(
        sql`explain (analyze, buffers, costs off) ${query}`,
      )) as unknown as Record<string, string>[],
    );
  });
}

async function explainAsOwner(label: string, query: string): Promise<void> {
  print(
    label,
    await asMigrator((m) =>
      m.unsafe<Record<string, string>[]>(`explain (analyze, buffers, costs off) ${query}`),
    ),
  );
}

export async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from incentive_accruals where entity_id = ${E}
                 and (month between '1990-01-01' and '1990-12-01'
                      or accrual_id in (select id from incentive_accruals where entity_id = ${E}
                                          and month between '1990-01-01' and '1990-12-01'))`;
      await tx`delete from incentive_closes where entity_id = ${E}
                 and month between '1990-01-01' and '1990-12-01'`;
      await tx`delete from incentive_rule_slabs where rule_id in
                 (select id from incentive_rules where entity_id = ${E} and effective_from = '1990-01-01')`;
      await tx`delete from incentive_rules where entity_id = ${E} and effective_from = '1990-01-01'`;
      await tx`delete from targets where entity_id = ${E} and starts_on = '1990-01-01'`;
      await tx`delete from user_entity_roles where user_id in
                 (select id from users where email like 'ehr-%@shakti.test')`;
      await clearTeamChanges(
        tx,
        tx`user_id in (select id from users where email like 'ehr-%@shakti.test')`,
      );
      await tx`delete from users where email like 'ehr-%@shakti.test'`;
      await tx`delete from principals where display_name like ${`${NAME}%`}`;
    }),
  );
}

export async function seed(by: string): Promise<string> {
  await remove();
  return asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`
        insert into principals (id, kind, display_name)
        select app.uuid_v7(), 'user', ${NAME} || g from generate_series(1, ${PEOPLE}::int) g`;
      await tx`
        insert into users (id, name, email)
        select p.id, p.display_name, 'ehr-' || replace(p.display_name, ${NAME}, '') || '@shakti.test'
          from principals p where p.display_name like ${`${NAME}%`}`;
      await tx`
        insert into user_entity_roles (id, user_id, entity_id, role_id)
        select app.uuid_v7(), u.id, ${E}, (select id from roles where key = 'tele_caller_lc')
          from users u where u.email like 'ehr-%@shakti.test'`;
      const [rule] = await tx<{ id: string }[]>`
        insert into incentive_rules (id, entity_id, role_key, metric, version, effective_from, mode,
                                     release_on, published_by)
        select app.uuid_v7(), ${E}, 'tele_caller_lc', 'calls', coalesce(max(version), 0) + 1,
               '1990-01-01', 'flat', 'month_confirmed', ${by}
          from incentive_rules where entity_id = ${E} and role_key = 'tele_caller_lc' and metric = 'calls'
        returning id`;
      const ruleId = rule?.id ?? '';
      await tx`insert into incentive_rule_slabs (id, entity_id, rule_id, from_pct, per_unit)
               values (app.uuid_v7(), ${E}, ${ruleId}, 0, 10.00)`;
      await tx`
        insert into targets (id, entity_id, scope, subject_id, team_id, metric, period, starts_on, value, set_by,
                             set_at)
        select app.uuid_v7(), ${E}, 'caller', u.id, (select id from teams order by id limit 1), 'calls',
               'month', '1990-01-01', 100, ${by}, '1990-01-01T00:00:00+05:30'
          from users u where u.email like 'ehr-%@shakti.test'`;
      await tx`
        insert into incentive_closes (id, entity_id, month, closed_by)
        select app.uuid_v7(), ${E}, make_date(1990, g, 1), ${by} from generate_series(1, 12) g`;
      await tx`
        insert into incentive_accruals (id, entity_id, seq, kind, state, outcome, user_id, rule_id, month,
                                        metric, target, actual, slab_pct, rate, measure, amount, created_by)
        select app.uuid_v7(), ${E}, 0, 'accrue', 'accrued', 'earned', u.id, ${ruleId}, make_date(1990, g, 1),
               'calls', 100, 50, 0, 10.00, 50, 500.00, ${by}
          from users u cross join generate_series(1, 12) g where u.email like 'ehr-%@shakti.test'`;
      await tx`
        insert into incentive_accruals (id, entity_id, accrual_id, seq, kind, state, user_id, rule_id, amount,
                                        created_by)
        select app.uuid_v7(), a.entity_id, a.id, 1, 'release', 'released', a.user_id, a.rule_id, a.amount, ${by}
          from incentive_accruals a
         where a.entity_id = ${E} and a.kind = 'accrue' and a.month between '1990-01-01' and '1990-12-01'
           and right(a.id::text, 1) in ('0', '2', '4', '6', '8', 'a', 'c', 'e')`;
      await tx`analyze incentive_accruals`;
      await tx`analyze incentive_closes`;
      const [one] = await tx<{ id: string }[]>`
        select id from users where email = 'ehr-1000@shakti.test'`;
      return one?.id ?? '';
    }),
  );
}

async function main(): Promise<void> {
  await prepareDatabase();
  const exec = await createTestPrincipal('executive');
  const person = await seed(exec.id);
  const hr = principalFor('hr_admin', [E]);
  const own = principalFor('tele_caller_lc', [E], { id: person });
  const month = monthAccrualsSql(E, MONTH, {});

  await explain(
    "listIncentiveMonth, HR: the month's first page of payees",
    hr,
    sql`select m.kind, m.payee from (${month}) m group by m.kind, m.payee order by m.payee limit 51`,
  );
  await explain(
    "listIncentiveMonth, HR: a later page's payees",
    hr,
    sql`select m.kind, m.payee from (${monthAccrualsSql(E, MONTH, { payeeAfter: person })}) m
         group by m.kind, m.payee order by m.payee limit 51`,
  );
  await explain(
    'listIncentiveMonth, a person: their own month',
    own,
    sql`select m.kind, m.payee from (${month}) m group by m.kind, m.payee order by m.payee limit 51`,
  );
  await explain(
    'readIncentiveStatement, a person: their own statement',
    own,
    sql`select m.id, a.metric from (${monthAccrualsSql(E, MONTH, { payee: { kind: 'person', id: person } })}) m
          join incentive_accruals a on a.id = m.id`,
  );
  await explain(
    'listIncentiveMonths, HR: the closed months',
    hr,
    sql`select month, confirmed_at from incentive_closes where entity_id = ${E} order by month desc limit 240`,
  );
  // The close's reads, as the definers run them (the table owner).
  await explainAsOwner(
    'close: the rules in force for the month',
    `select distinct on (r.role_key, r.metric) r.* from incentive_rules r
      where r.entity_id = ${String(E)} and r.effective_from <= '${MONTH}-01'
      order by r.role_key, r.metric, r.version desc`,
  );
  await explainAsOwner(
    "close: the people holding the rule's role, with their monthly targets",
    `select u.user_id, (select t.value from targets t
                         where t.entity_id = ${String(E)} and t.scope = 'caller' and t.subject_id = u.user_id
                           and t.period = 'month' and t.metric = 'calls' and t.starts_on <= '${MONTH}-01'
                           and t.set_at < ('${MONTH}-01'::date + interval '1 month')::timestamp
                                            at time zone 'Asia/Kolkata'
                         order by t.starts_on desc, t.set_at desc, t.id desc limit 1)
       from user_entity_roles u join roles ro on ro.id = u.role_id
      where u.entity_id = ${String(E)} and ro.key = 'tele_caller_lc'`,
  );
  await explainAsOwner(
    "close: R1's figures for every person (app.target_actuals_figures)",
    `select * from app.target_actuals_figures(${String(E)}::smallint, '${MONTH}-01'::timestamptz,
       '1990-07-01'::timestamptz,
       (select array_agg(id) from users where email like 'ehr-%@shakti.test'))`,
  );
  await explainAsOwner(
    "the daily close's months due: the company's earliest referral partner's commission copied",
    `select min(a.month) from incentive_accruals a
      where a.entity_id = ${String(E)} and a.partner_id is not null and a.kind = 'accrue'`,
  );
  await explainAsOwner(
    'a payee named only with an accrual in the company (app.incentive_payees)',
    `select u.id from users u
      where u.id = '${person}'
        and exists (select 1 from incentive_accruals x
                     where x.user_id = u.id and x.entity_id = ${String(E)} and x.kind = 'accrue')`,
  );
  await remove();
  await closeDb();
}

// Run as a script; imported (RP1b's `margins-explain.ts` builds its data with `seed()`), it
// only lends its seed.
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
