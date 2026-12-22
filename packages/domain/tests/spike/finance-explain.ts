// G5's finance plans at volume (docs/runs/phase5/g5-phase5-exit.md point 10, recorded in
// docs/04-architecture-appendix/finance.md):
// `pnpm --filter @shakti/domain exec tsx tests/spike/finance-explain.ts`.
// Fills the local database with a year of company 1's orders at the group's scale: 10,000 made-up
// customers and dealers (accounts named `FEX/`), 30,000 confirmed orders on them with two payment
// milestones each, a quarter of the orders due or part paid over the last 120 days; and 5,000
// vouchers waiting in the review queue beside 60,000 linked ones. First it times FN6's pure
// roll-up over 1,000 generated jobs; then it prints `EXPLAIN (ANALYZE, BUFFERS)` of every
// statement of the ageing view (`readAgeing`) as Accounts of company 1 and as the Executive, on
// app_user and on app_reader, and of the review queue's first page (`listReconQueue`) as Accounts
// on both pools, and of a held Tally check of 7,000 records, 3,500 of them receipts that pay an
// order (`listHeldTallyVouchers`, first page), with each read's times over 20 runs (p50, p95, longest) against NFR-01's 300 ms,
// and last the plan of the Phase 5 alert's count (`app.finance_alert_counts()`). Removes what it
// made at the end. Local database only (prepareDatabase refuses any other host). Not part of CI.
import type { Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
  principalFor,
  tierId,
} from '@shakti/db/testing';
import { rollupJobCost, rollupJobCosts, type GroupedJob } from '../../src/finance/job-cost';
import { readAgeing } from '../../src/queries/finance/ageing';
import { listReconQueue } from '../../src/queries/finance/reconciliation';
import { listHeldTallyVouchers } from '../../src/queries/tally/connector';
import { explainQuery } from './job-costs-explain';

const ACCOUNTS = 10_000;
const DEALERS = 2_000;
const ORDERS = 30_000;
const WAITING = 5_000;
const LINKED = 60_000;
const HELD = 7_000;
const RUNS = 20;
const MARK = 'FEX/';

async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const orders = tx`select id from sales_orders where so_no like ${`${MARK}%`}`;
      await tx`delete from payments where sales_order_id in (${orders})`;
      await tx`delete from reconciliation_links where sales_order_id in (${orders})`;
      await tx`delete from tally_snapshots where tally_company like ${`${MARK}%`}`;
      await tx`delete from payment_milestones where sales_order_id in (${orders})`;
      await tx`delete from sales_orders where so_no like ${`${MARK}%`}`;
      await tx`delete from tally_vouchers where voucher_no like ${`${MARK}%`}`;
      await tx`delete from tally_connectors where name like ${`${MARK}%`}`;
      await tx`delete from principals where display_name like ${`${MARK}%`} and kind = 'system'`;
      const accounts = tx`select id from accounts where name like ${`${MARK}%`}`;
      await tx`delete from account_entities where account_id in (${accounts})`;
      await tx`delete from accounts where name like ${`${MARK}%`}`;
    }),
  );
}

async function seed(by: string): Promise<void> {
  await remove();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`
        insert into accounts (id, type, name, created_by)
        select app.uuid_v7(), case when g <= ${DEALERS} then 'dealer' else 'farm' end,
               ${MARK} || g, ${by}
          from generate_series(1, ${ACCOUNTS}::int) g`;
      await tx`
        insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        select app.uuid_v7(), a.id, 1, ${by}, ${by} from accounts a where a.name like ${`${MARK}%`}`;
      // Each order on one of the accounts in turn, confirmed over the last year.
      await tx`
        with a as (
          select id, type, row_number() over (order by id) as n
            from accounts where name like ${`${MARK}%`}
        )
        insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                                  place_of_supply_state, supply_kind, state, subtotal, cgst, sgst,
                                  igst, tax_total, round_off, grand_total, confirmed_at,
                                  confirmed_by, created_by, created_at)
        select app.uuid_v7(), 1, ${MARK} || g, '2026-27', a.id, a.type,
               case when a.type = 'dealer' then ${tierId('dealer')}::uuid else ${tierId('retail')}::uuid end,
               '08', 'intra', 'confirmed', 10000, 0, 0, 0, 0, 0, 10000,
               now() - make_interval(mins => (g * 17)::int), ${by}, ${by},
               now() - make_interval(mins => (g * 17)::int)
          from generate_series(1, ${ORDERS}::int) g
          join a on a.n = 1 + (g % ${ACCOUNTS})`;
      // Two milestones an order: the advance paid; the balance due or part paid on a quarter of
      // them, falling due over the last 120 days, and not yet due on the rest.
      await tx`
        insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                                        paid_amount, due_rule, due_on, state, created_by)
        select app.uuid_v7(), 1, so.id, k.seq, k.key, k.label, k.amount,
               case when k.seq = 1 then k.amount
                    when q.quarter and q.n % 2 = 0 then 2000 else 0 end,
               'on_confirmation',
               case when k.seq = 1 or q.quarter then (now() - make_interval(days => (q.n % 120)::int))::date end,
               case when k.seq = 1 then 'paid'
                    when q.quarter and q.n % 2 = 0 then 'part_paid'
                    when q.quarter then 'due' else 'pending' end,
               ${by}
          from (select id, row_number() over (order by id) as n,
                       row_number() over (order by id) % 4 = 0 as quarter
                  from sales_orders where so_no like ${`${MARK}%`}) q
          join sales_orders so on so.id = q.id,
               (values (1, 'advance', 'Advance', 3000), (2, 'balance', 'Balance', 7000))
                 as k(seq, key, label, amount)`;
      const connector = (await tx<{ id: string }[]>`select app.uuid_v7() as id`)[0]?.id ?? '';
      await tx`insert into principals (id, kind, display_name) values (${connector}, 'system', ${`${MARK} connector`})`;
      await tx`insert into tally_connectors (id, name, key_sealed, key_hint, created_by)
        values (${connector}, ${`${MARK} connector`}, ${tx.json({ v: 1 })}, 'fex1', ${by})`;
      await tx`
        insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id, type,
                                    type_name, voucher_no, voucher_date, party_name, amount,
                                    is_cancelled, is_optional, payload_json, state,
                                    state_changed_at, received_at, updated_at)
        select app.uuid_v7(), 1, ${`${MARK} Tally`}, ${connector}, ${MARK} || g, g,
               case when g % 3 = 0 then 'receipt' else 'sales' end, 'Sales', ${MARK} || g,
               (now() - make_interval(days => (g % 60)::int))::date, 'Party ' || (g % 900), 1180,
               false, false, '{}'::jsonb, 'unlinked',
               now() - make_interval(hours => (g % 200)::int), now(), now()
          from generate_series(1, ${WAITING}::int) g`;
      // A year's vouchers already linked beside them, two an order, which the queue never shows.
      await tx`
        insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id, type,
                                    type_name, voucher_no, voucher_date, party_name, amount,
                                    is_cancelled, is_optional, payload_json, state,
                                    state_changed_at, received_at, updated_at)
        select app.uuid_v7(), 1, ${`${MARK} Tally`}, ${connector}, ${`${MARK}L/`} || g,
               ${WAITING} + g, case when g % 2 = 0 then 'receipt' else 'sales' end, 'Sales',
               ${`${MARK}L/`} || g, (now() - make_interval(days => (g % 365)::int))::date,
               'Party ' || (g % 900), 1180, false, false, '{}'::jsonb, 'linked', now(), now(), now()
          from generate_series(1, ${LINKED}::int) g`;
      // Each linked receipt pays the advance of one order, and a check that would mark the first of
      // the linked records removed waits for Accounts.
      await tx`
        insert into reconciliation_links (id, entity_id, tally_voucher_id, voucher_alter_id,
                                          sales_order_id, ref_type, ref_id, method, applied,
                                          created_by)
        select app.uuid_v7(), 1, v.id, v.alter_id, so.id, 'sales_order', so.id, 'buyer_order_no',
               1180, ${by}
          from tally_vouchers v
          join sales_orders so
            on so.so_no = ${MARK} || (substr(v.voucher_no, ${`${MARK}L/`.length + 1}::int)::int / 2)
         where v.voucher_no like ${`${MARK}L/%`} and v.type = 'receipt'`;
      await tx`
        insert into payments (id, entity_id, account_id, sales_order_id, payment_milestone_id,
                              tally_voucher_id, reconciliation_link_id, source, amount, paid_on,
                              created_by)
        select app.uuid_v7(), 1, so.account_id, so.id, pm.id, l.tally_voucher_id, l.id,
               'tally_receipt', 1180, now()::date, ${by}
          from reconciliation_links l
          join sales_orders so on so.id = l.sales_order_id and so.so_no like ${`${MARK}%`}
          join payment_milestones pm on pm.sales_order_id = so.id and pm.seq = 1`;
      await tx`
        insert into tally_snapshots (id, entity_id, tally_company, connector_id, as_of, from_date,
                                     guid_count, live, tombstoned, missing, reappeared, state,
                                     held_guids, compared_at, created_at)
        select app.uuid_v7(), 1, ${`${MARK} Tally`}, ${connector}, now() + interval '1 minute',
               '2026-04-01', ${WAITING + LINKED - HELD}, ${WAITING + LINKED}, 0, 0, 0, 'held',
               array(select ${`${MARK}L/`} || g from generate_series(1, ${HELD}::int) g), now(), now()`;
      await tx`analyze accounts, account_entities, sales_orders, payment_milestones, tally_vouchers,
                       reconciliation_links, payments, tally_snapshots`;
    }),
  );
}

/** Each read's times over `RUNS` runs, in milliseconds: p50, p95 and the longest. */
async function timed(
  label: string,
  who: Principal,
  reader: boolean,
  query: (ctx: RequestContext) => Promise<unknown>,
): Promise<void> {
  const times: number[] = [];
  for (let i = 0; i < RUNS; i += 1) {
    const started = performance.now();
    await withRequestContext(who, {}, (ctx) => query(ctx), { reader });
    times.push(performance.now() - started);
  }
  times.sort((a, b) => a - b);
  const at = (p: number) => times[Math.min(times.length - 1, Math.ceil(p * times.length) - 1)] ?? 0;
  process.stdout.write(
    `\n=== ${label} (${reader ? 'app_reader' : 'app_user'}): ${String(RUNS)} runs, ` +
      `p50 ${at(0.5).toFixed(1)} ms, p95 ${at(0.95).toFixed(1)} ms, ` +
      `longest ${(times.at(-1) ?? 0).toFixed(1)} ms ===\n`,
  );
}

/**
 * The pure roll-up for 1,000 jobs (FN6's `rollupJobCost()` per job, then `rollupJobCosts()` into
 * company, segment and engineer groups), timed over `RUNS` runs: the arithmetic behind the summary
 * view, apart from its reads.
 */
function timeRollup(): void {
  const types = ['material', 'labour', 'expense', 'warranty', 'other'] as const;
  const times: number[] = [];
  let groups = 0;
  for (let run = 0; run < RUNS; run += 1) {
    const started = performance.now();
    const jobs: GroupedJob[] = [];
    for (let j = 0; j < 1_000; j += 1) {
      const rollup = rollupJobCost({
        entries: Array.from({ length: 30 }, (_, k) => ({
          type: types[k % 5] ?? 'other',
          amount: BigInt(10_000 + j + k),
        })),
        budget: j % 7 === 0 ? null : { amount: 800_000n, uncostedItems: j % 11 === 0 ? 1 : 0 },
        revenue: [1_180_000n, j % 5 === 0 ? -118_000n : 0n],
      });
      jobs.push({
        rollup,
        groups: [
          'company:1',
          `segment:${j % 2 === 0 ? 'farmer_pumps' : 'commercial_epc'}`,
          `engineer:${String(j % 40)}`,
        ],
      });
    }
    groups = rollupJobCosts(jobs).length;
    times.push(performance.now() - started);
  }
  times.sort((a, b) => a - b);
  const at = (p: number) => times[Math.min(times.length - 1, Math.ceil(p * times.length) - 1)] ?? 0;
  process.stdout.write(
    `\n=== the pure roll-up of 1,000 jobs into ${String(groups)} groups: ${String(RUNS)} runs, ` +
      `p50 ${at(0.5).toFixed(2)} ms, p95 ${at(0.95).toFixed(2)} ms, ` +
      `longest ${(times.at(-1) ?? 0).toFixed(2)} ms ===\n`,
  );
}

async function main(): Promise<void> {
  timeRollup();
  await prepareDatabase();
  const accountsRow = await createTestPrincipal('accounts', [1]);
  const accounts = principalFor('accounts', [1], { id: accountsRow.id });
  const exec = principalFor('executive', [1], {
    id: (await createTestPrincipal('executive', [1])).id,
  });
  await seed(accountsRow.id);
  const [counts] = await asMigrator(
    (m) => m<{ orders: number; milestones: number; open: number; waiting: number }[]>`
      select (select count(*)::int from sales_orders where entity_id = 1) as orders,
             (select count(*)::int from payment_milestones where entity_id = 1) as milestones,
             (select count(*)::int from payment_milestones
               where entity_id = 1 and state in ('due', 'part_paid')) as open,
             (select count(*)::int from tally_vouchers
               where entity_id = 1 and state in ('unlinked', 'tombstoned')) as waiting`,
  );
  process.stdout.write(`\nrows of company 1: ${JSON.stringify(counts)}\n`);
  const [check] = await asMigrator(
    (m) => m<{ id: string }[]>`
      select id from tally_snapshots where tally_company = ${`${MARK} Tally`} and state = 'held'`,
  );
  const held = { snapshotId: check?.id ?? '', limit: 50 };
  for (const reader of [false, true]) {
    await explainQuery('a held Tally check, first page, as Accounts', accounts, reader, (ctx) =>
      listHeldTallyVouchers(ctx, held),
    );
    await timed('a held Tally check, first page, as Accounts', accounts, reader, (ctx) =>
      listHeldTallyVouchers(ctx, held),
    );
    for (const [name, who] of [
      ['Accounts', accounts],
      ['the Executive', exec],
    ] as const) {
      await explainQuery(`the ageing view as ${name}`, who, reader, (ctx) =>
        readAgeing(ctx, { entityId: 1 }),
      );
      await timed(`the ageing view as ${name}`, who, reader, (ctx) =>
        readAgeing(ctx, { entityId: 1 }),
      );
    }
    await explainQuery('the review queue, first page, as Accounts', accounts, reader, (ctx) =>
      listReconQueue(ctx, { entityId: 1 }),
    );
    await timed('the review queue, first page, as Accounts', accounts, reader, (ctx) =>
      listReconQueue(ctx, { entityId: 1 }),
    );
  }
  // The Phase 5 alert's count (`app.finance_alert_counts()`), its statement as the definer's
  // owner runs it.
  await asMigrator(async (m) => {
    const plan = await m<Record<string, string>[]>`
      explain (analyze, buffers, costs off)
      with waiting as (
        select v.entity_id, v.state_changed_at from public.tally_vouchers v
         where v.state in ('unlinked', 'tombstoned')
        union all
        select v.entity_id, v.state_changed_at from public.tally_purchase_vouchers v
         where v.state in ('unlinked', 'tombstoned')
      )
      select w.entity_id, count(*)::integer, min(w.state_changed_at)
        from waiting w group by w.entity_id`;
    process.stdout.write(
      `\n=== the alert's count (app.finance_alert_counts) ===\n${plan.map((r) => Object.values(r)[0]).join('\n')}\n`,
    );
  });
  await remove();
  await closeDb();
}

await main();
