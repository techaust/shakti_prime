// FN5 expense approval plans (docs/03-roadmap-appendix/phase5.md §8.1), beside F4's spike:
// `pnpm --filter @shakti/domain exec tsx tests/spike/expense-approval-explain.ts`.
// Fills the local database with 2,000 made-up people on company 1's staff list (names under
// `EFN `), ten of them managed by a made-up team lead, each with 20 expense claims of two lines
// across every state (40,000 claims, 80,000 lines; the paid ones in six monthly runs of 2,000),
// then prints `EXPLAIN (ANALYZE, BUFFERS)` under the policies of: the waiting list for Accounts,
// for the GM and for the team lead (`listExpenseClaims`' two state reads); the claim page (the
// claim, its lines and `app.expense_claimants()`); the month's selection of approved claims as
// the run (`app.expense_reimburse_month()`) and the preview make it; and the export of a run of
// 2,000 claims. Removes what it made at the end. Local database only (prepareDatabase refuses any
// other host). Not part of CI.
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
import { sql, type SQL } from 'drizzle-orm';

const PEOPLE = 2_000;
const PER_PERSON = 20;
const MANAGED = 10;
const NAME = 'EFN ';
const LIMIT = 51;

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

async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const people = tx`select id from employees where name like ${`${NAME}%`}`;
      await tx`delete from expense_lines where claim_id in
                 (select id from expense_claims where employee_id in (${people}))`;
      await tx`delete from expense_claims where employee_id in (${people})`;
      await tx`delete from expense_reimbursements where entity_id = 1
                 and month_end between '1990-01-01' and '1990-12-31'`;
      await tx`update employees set manager_id = null where name like ${`${NAME}%`}`;
      await tx`delete from employees where name like ${`${NAME}%`}`;
      await clearTeamChanges(
        tx,
        tx`user_id in (select id from users where email like 'efn-%@shakti.test')`,
      );
      await tx`delete from users where email like 'efn-%@shakti.test'`;
      await tx`delete from principals where display_name like ${`${NAME}%`}`;
    }),
  );
}

/** The made-up people, their claims in every state and the runs; answers the plans' ids. */
async function seed(by: string): Promise<{ lead: string; claim: string; run: string }> {
  await remove();
  return asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`
        insert into principals (id, kind, display_name)
        select app.uuid_v7(), 'user', ${NAME} || g from generate_series(0, ${PEOPLE}::int) g`;
      await tx`
        insert into users (id, name, email)
        select p.id, p.display_name, 'efn-' || replace(p.display_name, ${NAME}, '') || '@shakti.test'
          from principals p where p.display_name like ${`${NAME}%`}`;
      await tx`
        insert into employees (id, entity_id, user_id, name, joined_on, created_by)
        select app.uuid_v7(), 1, u.id, u.name, '2030-01-01', ${by}
          from users u where u.email like 'efn-%@shakti.test'`;
      // `EFN 0` is the team lead of the first ten people.
      const [lead] = await tx<{ id: string; user_id: string }[]>`
        select id, user_id from employees where name = ${`${NAME}0`}`;
      if (lead === undefined) throw new Error('no lead');
      await tx`update employees set manager_id = ${lead.id}
                where name in (select ${NAME} || g from generate_series(1, ${MANAGED}::int) g)`;
      // Six monthly runs of 1990, one per paid claim of each person.
      await tx`
        insert into expense_reimbursements (id, entity_id, month_end, claim_count, total, created_by)
        select app.uuid_v7(), 1, (date '1990-01-01' + make_interval(months => g::int) - interval '1 day')::date,
               ${PEOPLE}::int, ${PEOPLE}::int * 200, ${by}
          from generate_series(1, 6) g`;
      // Per person: 1 draft, 4 submitted, 3 approved by the manager, 4 approved, 2 rejected and
      // 6 paid, one in each run.
      await tx`
        insert into expense_claims (id, entity_id, employee_id, state, total, submitted_at,
                                    manager_approved_by, manager_approved_at, approved_by,
                                    approved_at, rejected_by, rejected_at, rejection_reason,
                                    reimbursed_at, reimbursement_id, created_by, created_at,
                                    updated_at)
        select app.uuid_v7(), 1, e.id, s.state, 200.00,
               case when s.state = 'draft' then null else now() - make_interval(days => g::int) end,
               case when s.state in ('manager_approved', 'approved', 'reimbursed') then ${lead.user_id}::uuid end,
               case when s.state in ('manager_approved', 'approved', 'reimbursed') then now() - make_interval(days => g::int) end,
               case when s.state in ('approved', 'reimbursed') then ${by}::uuid end,
               case when s.state = 'approved' then now() - make_interval(days => g::int)
                    when s.state = 'reimbursed' then timestamptz '1990-01-10' + make_interval(months => (g - 15)::int) end,
               case when s.state = 'rejected' then ${by}::uuid end,
               case when s.state = 'rejected' then now() end,
               case when s.state = 'rejected' then 'EFN not a business spend' end,
               case when s.state = 'reimbursed' then timestamptz '1990-01-20' + make_interval(months => (g - 15)::int) end,
               case when s.state = 'reimbursed' then
                 (select r.id from expense_reimbursements r
                   where r.entity_id = 1
                     and r.month_end = (date '1990-01-01' + make_interval(months => (g - 14)::int) - interval '1 day')::date)
               end,
               e.user_id, now() - make_interval(days => g::int), now()
          from employees e, generate_series(1, ${PER_PERSON}::int) g,
               lateral (select case when g = 1 then 'draft'
                                    when g <= 5 then 'submitted'
                                    when g <= 8 then 'manager_approved'
                                    when g <= 12 then 'approved'
                                    when g <= 14 then 'rejected'
                                    else 'reimbursed' end as state) s
         where e.name like ${`${NAME}%`} and e.name <> ${`${NAME}0`}`;
      await tx`
        insert into expense_lines (id, entity_id, claim_id, category, spent_on, amount, description,
                                   created_by, policy_limit, over_limit)
        select app.uuid_v7(), 1, c.id, case when g = 1 then 'fuel' else 'food' end,
               (c.created_at)::date, 100.00, 'EFN spend', c.created_by,
               case when g = 1 then 90.00 end, g = 1
          from expense_claims c, generate_series(1, 2) g
         where c.employee_id in (select id from employees where name like ${`${NAME}%`})`;
      const [claim] = await tx<{ id: string }[]>`
        select c.id from expense_claims c join employees e on e.id = c.employee_id
         where e.name = ${`${NAME}5`} and c.state = 'submitted' limit 1`;
      const [run] = await tx<{ id: string }[]>`
        select id from expense_reimbursements where entity_id = 1 and month_end = '1990-03-31'`;
      if (claim === undefined || run === undefined) throw new Error('no plan rows');
      await tx`analyze employees, expense_claims, expense_lines, expense_reimbursements`;
      return { lead: lead.user_id, claim: claim.id, run: run.id };
    }),
  );
}

/** `listExpenseClaims`' read of one state for the waiting list, oldest first. */
function waiting(state: string, extra: SQL = sql``): SQL {
  return sql`select c.id, c.entity_id, c.employee_id, c.state, c.submitted_at,
                    to_char(c.submitted_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
                    c.total
               from expense_claims c
              where c.entity_id = 1 and c.state = ${state} ${extra}
              order by c.submitted_at, c.id limit ${LIMIT}`;
}

async function main(): Promise<void> {
  await prepareDatabase();
  const accountsRow = await createTestPrincipal('accounts', [1]);
  const accounts = principalFor('accounts', [1], { id: accountsRow.id });
  const gm = principalFor('general_manager', [1], {
    id: (await createTestPrincipal('general_manager', [1])).id,
  });
  const ids = await seed(accountsRow.id);
  const lead = principalFor('sales_team_lead', [1], { id: ids.lead });
  // listExpenseClaims reads a team approver's people first, then names them in the list's read.
  const managed = await asPrincipal(lead, async (ctx) =>
    (
      (await ctx.tx.execute(
        sql`select id::text as id from app.expense_managed_employees() as id`,
      )) as unknown as { id: string }[]
    ).map((r) => r.id),
  );
  const [counts] = await asMigrator(
    (m) => m<{ claims: number; lines: number; runs: number }[]>`
      select (select count(*)::int from expense_claims) as claims,
             (select count(*)::int from expense_lines) as lines,
             (select count(*)::int from expense_reimbursements) as runs`,
  );
  process.stdout.write(`\nrows: ${JSON.stringify(counts)}\n`);

  await explain('Accounts waiting: submitted', accounts, waiting('submitted'));
  await explain(
    'Accounts waiting: approved by a manager, not by Accounts',
    accounts,
    waiting(
      'manager_approved',
      sql`and c.manager_approved_by is distinct from ${accounts.id}::uuid`,
    ),
  );
  // The page after a cursor that ends inside a group of claims sent in the same microsecond (the
  // seed sends each person's nth claim at one instant): the cursor carries the microseconds.
  const [edge] = await asMigrator(
    (m) => m<{ at: string; id: string }[]>`
      select to_char(submitted_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as at,
             id::text as id
        from expense_claims where entity_id = 1 and state = 'submitted'
       order by submitted_at, id offset ${LIMIT - 2} limit 1`,
  );
  if (edge === undefined) throw new Error('no cursor row');
  await explain(
    'Accounts waiting: submitted, the page after a cursor',
    accounts,
    waiting(
      'submitted',
      sql`and (c.submitted_at, c.id) > (${edge.at}::text::timestamptz, ${edge.id}::uuid)`,
    ),
  );
  await explain('GM waiting: submitted', gm, waiting('submitted'));
  await explain(
    'team lead waiting: submitted, the people he manages (app.expense_managed_employees())',
    lead,
    waiting(
      'submitted',
      sql`and c.employee_id not in (select e.id from employees e where e.user_id = ${ids.lead}::uuid)
          and c.employee_id = any (string_to_array(${managed.join(',')}, ',')::uuid[])`,
    ),
  );
  await explain(
    'a state’s view: approved, newest first',
    accounts,
    sql`select c.id from expense_claims c where c.entity_id = 1 and c.state = 'approved'
         order by c.submitted_at desc, c.id desc limit ${LIMIT}`,
  );
  await explain(
    'the claim page: the claim',
    accounts,
    sql`select * from expense_claims c where c.id = ${ids.claim}::uuid and c.entity_id = 1`,
  );
  await explain(
    'the claim page: its lines',
    accounts,
    sql`select * from expense_lines l where l.claim_id = ${ids.claim}::uuid and l.entity_id = 1
         order by l.spent_on, l.id`,
  );
  await explain(
    'the claim page: its person (app.expense_claimants)',
    accounts,
    sql`select * from app.expense_claimants(array[${ids.claim}::uuid])`,
  );
  await explain(
    'the month’s preview: approved before the next month began, as Accounts read it',
    accounts,
    sql`select c.id, c.approved_at, c.total from expense_claims c
         where c.entity_id = 1 and c.state = 'approved'
           and c.approved_at < ((date '2099-12-31' + 1)::timestamp at time zone 'Asia/Kolkata')
         order by c.approved_at, c.id limit 200`,
  );
  await asMigrator(async (m) => {
    print(
      'the run’s selection, as app.expense_reimburse_month() locks it (owner)',
      await m.begin(
        (tx) => tx<Record<string, string>[]>`
          explain (analyze, buffers, costs off)
          select c.id, c.total from expense_claims c
           where c.entity_id = 1 and c.state = 'approved'
             and c.approved_at < ((date '2099-12-31' + 1)::timestamp at time zone 'Asia/Kolkata')
           order by c.id for update`,
      ),
    );
  });
  await explain(
    'the export: a run’s claims',
    accounts,
    sql`select c.id, c.total, c.submitted_at, c.approved_at from expense_claims c
         where c.reimbursement_id = ${ids.run}::uuid and c.entity_id = 1 order by c.id`,
  );
  await explain(
    'the export: their lines’ categories',
    accounts,
    sql`select distinct l.claim_id, l.category from expense_lines l
         where l.claim_id in (select c.id from expense_claims c
                               where c.reimbursement_id = ${ids.run}::uuid and c.entity_id = 1)
           and l.entity_id = 1`,
  );
  await remove();
  await closeDb();
}

await main();
