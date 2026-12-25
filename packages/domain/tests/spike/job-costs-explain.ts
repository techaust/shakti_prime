// FN6 job costing plans (docs/03-roadmap-appendix/phase5.md §8.2, point 12 of its brief):
// `pnpm --filter @shakti/domain exec tsx tests/spike/job-costs-explain.ts`.
// Fills the local database with 4 companies of 1,000 made-up jobs each (orders numbered `JCX/`,
// confirmed over the last 300 days, each with a project, a budget, 30 job cost entries half on the
// order and half on the project, two linked Tally vouchers, a sale and a credit note, and two
// visits, one by an engineer and one by a crew), and 26,000 older orders beside them, 30,000 in all,
// each with a linked sale and receipt (a set worked out for a statement covers these too), then prints `EXPLAIN (ANALYZE, BUFFERS)` of every
// statement the three queries send, as Accounts of company 1 on app_user and on app_reader, and
// as the Executive of every company for the summary: the job list (a page, and filtered by
// engineer), the job sheet (the order, its projects, its entries with their sources, its vouchers
// and its engineers), and the summary by company, segment and engineer. The Executive's summaries
// are also timed over 100 runs each (p50, p95, longest) on both pools against NFR-01's 300 ms, a
// number of runs whose p95 hardly moves from one reading to the next. The job costs page
// (docs/runs/phase7/vs-insight.md: a year of jobs to the report's cap, the ones over budget first)
// is explained and timed the same way, as the Executive and as Accounts. Then each writer's lookup
// inside its trigger, as the table owner runs it: the movement's dispatch and the serial's
// dispatch. Removes what it made at the end. Local database only (prepareDatabase refuses any
// other host). Not part of CI.
import { newId, type Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  createTestUser,
  prepareDatabase,
  principalFor,
  tierId,
} from '@shakti/db/testing';
import { fileURLToPath } from 'node:url';
import { sql, type SQL } from 'drizzle-orm';
import { getJobCost, listJobCosts, readJobCostSummary } from '../../src/queries/finance/job-costs';
import { readJobCostsAgainstBudget } from '../../src/queries/reports/index';
import { removeLeads, seedOrders, seedOwners, timed } from './finance-volume';

const COMPANIES = [1, 2, 3, 4];
const JOBS = 1_000;
const ENTRIES = 30;
/** Orders of each company confirmed before the period read, beside its jobs: 30,000 in all. */
const OLDER = 6_500;
const MARK = 'JCX/';

function print(label: string, rows: Record<string, string>[]): void {
  process.stdout.write(`\n=== ${label} ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`);
}

/**
 * Runs the query with a transaction whose every statement is first explained (and then run, so
 * the query goes on as it would), each plan printed under the label and the statement's number.
 */
export async function explainQuery(
  label: string,
  who: Principal,
  reader: boolean,
  query: (ctx: RequestContext) => Promise<unknown>,
): Promise<void> {
  await withRequestContext(
    who,
    {},
    async (ctx) => {
      let n = 0;
      const explaining = new Proxy(ctx.tx, {
        get(target, key, receiver) {
          if (key !== 'execute') return Reflect.get(target, key, receiver) as unknown;
          return async (q: SQL) => {
            n += 1;
            print(
              `${label} (${reader ? 'app_reader' : 'app_user'}), statement ${String(n)}`,
              (await target.execute(
                sql`explain (analyze, buffers, costs off) ${q}`,
              )) as unknown as Record<string, string>[],
            );
            return target.execute(q);
          };
        },
      });
      await query({ ...ctx, tx: explaining });
    },
    { reader },
  );
}

export async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const orders = tx`select id from sales_orders where so_no like ${`${MARK}%`}`;
      const projects = tx`select id from projects where sales_order_id in (${orders})`;
      await tx`delete from job_cost_entries where so_id in (${orders}) or project_id in (${projects})`;
      await tx`delete from job_budgets where sales_order_id in (${orders})`;
      await tx`delete from reconciliation_links where sales_order_id in (${orders})`;
      await tx`delete from tally_vouchers where voucher_no like ${`${MARK}%`}`;
      await tx`delete from schedule_slots where project_id in (${projects})`;
      await tx`delete from crew_members where crew_id in (select id from crews where name like ${`${MARK}%`})`;
      await tx`delete from crews where name like ${`${MARK}%`}`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from projects where sales_order_id in (${orders})`;
      await tx`delete from sales_orders where so_no like ${`${MARK}%`}`;
      await removeLeads(tx, MARK);
      await tx`delete from tally_connectors where name like ${`${MARK}%`}`;
      await tx`delete from account_entities where account_id in (select id from accounts where name like ${`${MARK}%`})`;
      await tx`delete from accounts where name like ${`${MARK}%`}`;
    }),
  );
}

/** The made-up jobs of every company; answers one order of company 1 and its engineer. */
export async function seed(by: string, engineers: Map<number, string>): Promise<string> {
  await remove();
  return asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const connector = (await tx<{ id: string }[]>`select app.uuid_v7() as id`)[0]?.id ?? '';
      await tx`insert into principals (id, kind, display_name) values (${connector}, 'system', ${`${MARK} connector`})`;
      await tx`insert into tally_connectors (id, name, key_sealed, key_hint, created_by)
        values (${connector}, ${`${MARK} connector`}, ${tx.json({ v: 1 })}, 'jcx1', ${by})`;
      for (const e of COMPANIES) {
        const account = (await tx<{ id: string }[]>`select app.uuid_v7() as id`)[0]?.id ?? '';
        await tx`insert into accounts (id, type, name, created_by) values (${account}, 'farm', ${`${MARK}${String(e)}`}, ${by})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (app.uuid_v7(), ${account}, ${e}, ${by}, ${by})`;
        await tx`
          insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                                    place_of_supply_state, supply_kind, state, subtotal, cgst, sgst,
                                    igst, tax_total, round_off, grand_total, confirmed_at,
                                    confirmed_by, created_by, created_at)
          select app.uuid_v7(), ${e}, ${MARK} || ${e}::text || '/' || g, '2026-27', ${account}, 'farm',
                 ${tierId('dealer')}, '08', 'intra', 'dispatched', 10000, 0, 0, 0, 0, 0, 10000,
                 now() - make_interval(mins => (g * 431)::int), ${by}, ${by}, now() - interval '400 days'
            from generate_series(1, ${JOBS}::int) g`;
        await tx`
          insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                                scheme, flow, owner_id, created_by)
          select app.uuid_v7(), so.entity_id, replace(so.so_no, ${MARK}, 'JCXP/'), '2026-27', so.id,
                 so.account_id, case when random() < 0.5 then 'farmer_pumps' else 'commercial_epc' end,
                 'none', 'standard', ${by}, ${by}
            from sales_orders so where so.entity_id = ${e} and so.so_no like ${`${MARK}%`}`;
        await tx`
          insert into project_milestones (id, entity_id, project_id, position, key)
          select app.uuid_v7(), p.entity_id, p.id, 1, 'install'
            from projects p where p.entity_id = ${e} and p.project_no like 'JCXP/%'`;
        await tx`
          insert into job_budgets (sales_order_id, entity_id, amount, uncosted_items, taken_at)
          select so.id, so.entity_id, 8000, 0, so.confirmed_at
            from sales_orders so where so.entity_id = ${e} and so.so_no like ${`${MARK}%`}`;
        await tx`
          insert into job_cost_entries (id, entity_id, project_id, so_id, type, amount, incurred_on,
                                        ref_type, ref_id, created_by)
          select app.uuid_v7(), so.entity_id,
                 case when g % 2 = 0 then p.id end, case when g % 2 = 1 then so.id end,
                 (array['material', 'labour', 'expense', 'warranty', 'other'])[1 + g % 5],
                 100 + g, (so.confirmed_at)::date, (array['stock_movement', 'project_cost_line', 'expense_line', 'warranty_replacement', 'warranty_credit'])[1 + g % 5], app.uuid_v7(), ${by}
            from sales_orders so join projects p on p.sales_order_id = so.id,
                 generate_series(1, ${ENTRIES}::int) g
           where so.entity_id = ${e} and so.so_no like ${`${MARK}%`}`;
        await tx`
          insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id, type,
                                      type_name, voucher_no, voucher_date, amount, is_cancelled,
                                      is_optional, payload_json, state, state_changed_at,
                                      received_at, updated_at)
          select app.uuid_v7(), so.entity_id, ${`${MARK} Tally`}, ${connector},
                 so.id::text || '-' || k, 1, k, k, ${MARK} || so.so_no || '/' || k,
                 (so.confirmed_at)::date, case when k = 'sales' then 11800 else 1180 end, false, false,
                 jsonb_build_object('ledgerEntries', jsonb_build_array(
                   jsonb_build_object('ledgerName', 'Party', 'amount', '11800.00'),
                   jsonb_build_object('ledgerName', 'Output CGST 9%', 'amount', '-900.00'),
                   jsonb_build_object('ledgerName', 'Output SGST 9%', 'amount', '-900.00')),
                   'inventoryEntries', '[]'::jsonb),
                 'linked', now(), now(), now()
            from sales_orders so, unnest(array['sales', 'credit_note']) k
           where so.entity_id = ${e} and so.so_no like ${`${MARK}%`}`;
        await tx`
          insert into reconciliation_links (id, entity_id, tally_voucher_id, voucher_alter_id,
                                            sales_order_id, ref_type, ref_id, method, applied, created_by)
          select app.uuid_v7(), v.entity_id, v.id, 1, so.id, 'sales_order', so.id, 'manual', 0, ${by}
            from tally_vouchers v
            join sales_orders so on so.id = left(v.guid, 36)::uuid
           where v.entity_id = ${e} and v.voucher_no like ${`${MARK}%`} and so.entity_id = ${e}`;
        const engineer = engineers.get(e) ?? by;
        const crew = (await tx<{ id: string }[]>`select app.uuid_v7() as id`)[0]?.id ?? '';
        await tx`insert into crews (id, entity_id, name, lead_id, created_by)
          values (${crew}, ${e}, ${`${MARK}crew ${String(e)}`}, ${engineer}, ${by})`;
        await tx`insert into crew_members (id, entity_id, crew_id, person_id, created_by)
          values (app.uuid_v7(), ${e}, ${crew}, ${engineer}, ${by})`;
        await tx`
          insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, crew_id,
                                      starts_at, ends_at, state, proposed_by, created_by)
          select app.uuid_v7(), p.entity_id, p.id, pm.id,
                 case when k = 1 then ${engineer}::uuid end, case when k = 2 then ${crew}::uuid end,
                 now() + make_interval(days => k), now() + make_interval(days => k, hours => 2),
                 'proposed', ${by}, ${by}
            from projects p join project_milestones pm on pm.project_id = p.id,
                 generate_series(1, 2) k
           where p.entity_id = ${e} and p.project_no like 'JCXP/%'`;
      }
      await tx`analyze sales_orders, projects, job_cost_entries, job_budgets, tally_vouchers,
                       reconciliation_links, schedule_slots, crew_members, project_milestones`;
      const [one] = await tx<{ id: string }[]>`
        select id from sales_orders where entity_id = 1 and so_no like ${`${MARK}%`}
         order by confirmed_at desc limit 1 offset 10`;
      return one?.id ?? '';
    }),
  );
}

/** The companies' older orders, on customers and dealers of their own, each with two linked vouchers. */
async function seedOlder(by: string): Promise<void> {
  const owners = new Map<number, Principal[]>();
  for (const e of COMPANIES) owners.set(e, await seedOwners(e, 2));
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      for (const e of COMPANIES) {
        const accounts = `${MARK}older ${String(e)} `;
        await tx`
          insert into accounts (id, type, name, created_by)
          select app.uuid_v7(), case when g % 5 = 0 then 'dealer' else 'farm' end, ${accounts} || g,
                 ${by}
            from generate_series(1, 2000) g`;
        const prefix = `${MARK}older/${String(e)}/`;
        await seedOrders(tx, {
          entityId: e,
          accounts,
          prefix,
          orders: OLDER,
          beforeDays: 400,
          everyMinutes: 60,
          owners: owners.get(e) ?? [],
          by,
        });
        await tx`
          insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id,
                                      type, type_name, voucher_no, voucher_date, amount,
                                      is_cancelled, is_optional, payload_json, state,
                                      state_changed_at, received_at, updated_at)
          select app.uuid_v7(), so.entity_id, ${`${MARK} Tally`},
                 (select id from tally_connectors where name = ${`${MARK} connector`} limit 1),
                 so.id::text || '-' || k, 1, k, k, ${MARK} || so.so_no || '/' || k,
                 so.confirmed_at::date, 10000, false, false, '{}'::jsonb, 'linked', now(), now(),
                 now()
            from sales_orders so, unnest(array['sales', 'receipt']) k
           where so.entity_id = ${e} and so.so_no like ${`${prefix}%`}`;
        await tx`
          insert into reconciliation_links (id, entity_id, tally_voucher_id, voucher_alter_id,
                                            sales_order_id, ref_type, ref_id, method, applied,
                                            created_by)
          select app.uuid_v7(), v.entity_id, v.id, 1, so.id, 'sales_order', so.id, 'manual', 0,
                 ${by}
            from tally_vouchers v
            join sales_orders so on so.id = left(v.guid, 36)::uuid
           where v.entity_id = ${e} and v.voucher_no like ${`${MARK}${prefix}%`}`;
      }
      await tx`analyze accounts, account_entities, opportunities, quotes, sales_orders,
                       tally_vouchers, reconciliation_links`;
    }),
  );
}

async function main(): Promise<void> {
  await prepareDatabase();
  const accountsRow = await createTestPrincipal('accounts', [1]);
  const accounts = principalFor('accounts', [1], { id: accountsRow.id });
  const exec = principalFor('executive', COMPANIES, {
    id: (await createTestPrincipal('executive')).id,
  });
  const engineers = new Map<number, string>();
  for (const e of COMPANIES) {
    engineers.set(
      e,
      (await createTestUser([{ entityId: e, roleKey: 'field_engineer' }], { name: `${MARK}eng` }))
        .id,
    );
  }
  const orderId = await seed(accountsRow.id, engineers);
  await seedOlder(accountsRow.id);
  const [counts] = await asMigrator(
    (m) => m<{ orders: number; entries: number; vouchers: number }[]>`
      select (select count(*)::int from sales_orders) as orders,
             (select count(*)::int from job_cost_entries) as entries,
             (select count(*)::int from tally_vouchers) as vouchers`,
  );
  process.stdout.write(`\nrows: ${JSON.stringify(counts)}\n`);
  const period = { from: istDaysAgo(365), to: istDaysAgo(0) };

  for (const reader of [false, true]) {
    await explainQuery('the job list, a page', accounts, reader, (ctx) =>
      listJobCosts(ctx, { entityId: 1, ...period }),
    );
    await explainQuery('the job list, by an engineer', accounts, reader, (ctx) =>
      listJobCosts(ctx, { entityId: 1, ...period, engineerId: engineers.get(1) ?? '' }),
    );
    await explainQuery('the job sheet', accounts, reader, (ctx) =>
      getJobCost(ctx, { entityId: 1, orderId }),
    );
    for (const by of ['company', 'segment', 'engineer'] as const) {
      await explainQuery(`the summary of company 1 by ${by}`, accounts, reader, (ctx) =>
        readJobCostSummary(ctx, { entityId: 1, ...period, by }),
      );
    }
  }
  for (const reader of [false, true]) {
    for (const by of ['company', 'segment', 'engineer'] as const) {
      const summary = (ctx: RequestContext) => readJobCostSummary(ctx, { ...period, by });
      const label = `the summary of every company by ${by} (Executive)`;
      await explainQuery(label, exec, reader, summary);
      await timed(label, exec, reader, summary);
    }
  }

  // The job costs page: the variance report's own statements, ordered and counted in code.
  const page = (ctx: RequestContext) =>
    readJobCostsAgainstBudget(ctx, { entityId: 1, period: 'dates', filters: period });
  for (const [who, name] of [
    [exec, 'Executive'],
    [accounts, 'Accounts'],
  ] as const) {
    await explainQuery(`the job costs page, a year to the cap (${name})`, who, false, page);
    for (const reader of [false, true]) {
      await timed(`the job costs page, a year to the cap (${name})`, who, reader, page);
    }
  }

  // The writers' lookups, as the table owner runs them inside their triggers.
  // Real rows when the database holds any (an issue of a dispatch, a claim on a serial), else ids
  // of none: either way the lookups go by their keys.
  const [probe] = await asMigrator(
    (m) => m<{ movement: string | null; claim: string | null }[]>`
      select (select m.id from stock_movements m where m.reason = 'issue' and m.ref_type = 'dispatch'
               order by m.moved_at desc limit 1) as movement,
             (select c.id from warranty_claims c where c.serial_id is not null
               order by c.created_at desc limit 1) as claim`,
  );
  const movement = probe?.movement ?? newId();
  const claim = probe?.claim ?? newId();
  await asMigrator(async (m) => {
    print(
      'material: the movement’s dispatch (app.job_cost_from_movement)',
      await m<Record<string, string>[]>`
        explain (analyze, buffers, costs off)
        select m.id, m.entity_id, m.qty, m.moved_at, m.moved_by, d.sales_order_id
          from stock_movements m
          join dispatches d on d.id = m.ref_id and d.entity_id = m.entity_id
         where m.id = ${movement}::uuid and m.reason = 'issue' and m.ref_type = 'dispatch'
           and d.sales_order_id is not null`,
    );
    print(
      'warranty: the serial’s dispatch (app.warranty_claim_order)',
      await m<Record<string, string>[]>`
        explain (analyze, buffers, costs off)
        select d.sales_order_id
          from warranty_claims c
          join dispatch_serials ds on ds.serial_id = c.serial_id and ds.entity_id = c.entity_id
          join dispatches d on d.id = ds.dispatch_id and d.entity_id = ds.entity_id
         where c.id = ${claim}::uuid and d.state = 'delivered' and d.sales_order_id is not null
         order by d.delivered_at desc, d.id desc
         limit 1`,
    );
  });
  await remove();
  await closeDb();
}

function istDaysAgo(days: number): string {
  return new Date(Date.now() + 5.5 * 3_600_000 - days * 86_400_000).toISOString().slice(0, 10);
}

// Run as a script; imported (RP1b's `margins-explain.ts` builds its data with `seed()`), it
// only lends its seed.
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
