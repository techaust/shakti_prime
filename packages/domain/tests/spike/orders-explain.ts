// Order and dealer credit plans (docs/03-roadmap-appendix/phase1.md §8.3, brief S2): `pnpm --filter
// @shakti/domain spike:orders`. Fills the local database with made-up customers, leads and quotes
// in company 2 (customers named `EXPLO customer …`, dealers `EXPLO dealer …`, numbers under
// `EXPLO/`): 2,000 orders of accepted quotes and 18,000 orders of 200 dealers, each dealer with
// terms and an outstanding entry. Then prints `EXPLAIN (ANALYZE, BUFFERS)` for `/orders`, its
// status filter and number search, the ⌘K order search (RPT-03), Account 360's orders,
// `/dealer-credit` and the confirmation's credit position, and, with 1,600 orders still to send, the
// views of `/orders` and their counts and what one opened order reads, then `/dealer-credit` by how
// the dealers stand at 200 and 2,000 dealers, by hand and with the company's Tally books,
// run under the policies as an Executive, a General Manager, a Lead Converter and Accounts, as the
// screens run them. Everything it made is removed at the end. Local database only
// (prepareDatabase refuses any other host). Not part of CI; it lives under tests/ for the helpers.
import { ListOrderViewInput, newId, ORDER_VIEWS, type Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  prepareDatabase,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { leadSoldSql } from '../../src/queries/crm/lead-sold';
import { dealerCreditQuery, dealerPositionsSql } from '../../src/queries/sales/dealer-credit';
import {
  heldByDealerSql,
  heldOrdersOfSql,
  listDealerStandings,
} from '../../src/queries/sales/dealer-standings';
import { orderDealersQuery } from '../../src/queries/sales/order-dealers';
import { orderSearchQuery, salesOrderListQuery } from '../../src/queries/sales/list-orders';
import { orderProjectQuery, orderStockHeldQuery } from '../../src/queries/sales/order-cancel-ends';
import { unconfirmedOrdersQuery } from '../../src/queries/sales/order-facts';
import {
  orderHistoryQuery,
  orderPaidQuery,
  orderPapersQuery,
  orderViewSizesQuery,
} from '../../src/queries/sales/order-record';
import {
  orderViewCountsQuery,
  orderViewCountsWithoutPricesQuery,
  orderViewQuery,
  orderViewWithoutPricesQuery,
} from '../../src/queries/sales/order-views';
import { orderPageQuery } from '../../src/queries/sales/orders-without-prices';
import { salespeopleQuery } from '../../src/queries/sales/salespeople';

const ENTITY = 2;
const LEADS = 2000;
const DEALERS = 200;
const MANY_DEALERS = 2000;
const DEALER_ORDERS = 18_000;
const MINE = 200;

/** The query with its parameters written in, so `explain` can run it as one statement. */
function inline(query: { sql: string; params: unknown[] }): string {
  let text = query.sql;
  for (let i = query.params.length; i >= 1; i -= 1) {
    const value = query.params[i - 1];
    const literal =
      typeof value === 'number'
        ? String(value)
        : value instanceof Date
          ? `'${value.toISOString()}'`
          : value === null
            ? 'null'
            : `'${(typeof value === 'string' ? value : JSON.stringify(value)).replaceAll("'", "''")}'`;
    text = text.replaceAll(`$${String(i)}`, literal);
  }
  return text;
}

async function explainText(label: string, principal: Principal, text: string): Promise<void> {
  const plan = await asPrincipal(principal, async (ctx) => {
    const rows = (await ctx.tx.execute(
      sql.raw(`explain (analyze, buffers, costs off) ${text}`),
    )) as unknown as Record<string, string>[];
    return rows.map((r) => Object.values(r)[0]).join('\n');
  });
  process.stdout.write(`\n=== ${label} ===\n${plan}\n`);
}

async function explain(
  label: string,
  principal: Principal,
  build: (ctx: RequestContext) => { toSQL(): { sql: string; params: unknown[] } },
): Promise<void> {
  const text = await asPrincipal(principal, (ctx) => Promise.resolve(inline(build(ctx).toSQL())));
  await explainText(label, principal, text);
}

/** A raw `sql` fragment as one statement with its parameters written in. */
async function explainSql(
  label: string,
  principal: Principal,
  build: (ctx: RequestContext) => SQL,
): Promise<void> {
  const text = await asPrincipal(principal, (ctx) => {
    const query = new PgDialect().sqlToQuery(build(ctx));
    return Promise.resolve(inline(query));
  });
  await explainText(label, principal, text);
}

/**
 * The statement a definer of `orders_without_prices` runs, planned as its owner with the values
 * written in, since `explain` of the call shows only the function. The text is the function's own.
 */
async function explainDefiner(
  label: string,
  name: string,
  values: Record<string, string>,
): Promise<void> {
  const plan = await asMigrator(async (m) => {
    const [fn] = await m<{ body: string }[]>`
      select prosrc as body from pg_proc where oid = to_regproc(${`app.${name}`})`;
    let text = /return query\s([\s\S]*?);/.exec(fn?.body ?? '')?.[1] ?? '';
    for (const [key, value] of Object.entries(values)) {
      text = text.replaceAll(new RegExp(`\\b${key}\\b`, 'g'), () => value);
    }
    const rows = await m.unsafe<Record<string, string>[]>(
      `explain (analyze, buffers, costs off) ${text}`,
    );
    return rows.map((r) => Object.values(r)[0]).join('\n');
  });
  process.stdout.write(`\n=== ${label} ===\n${plan}\n`);
}

async function cleanUp(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const customers = tx`select id from accounts where name like 'EXPLO %'`;
      await tx`alter table dealer_terms disable trigger dealer_terms_append_only`;
      await tx`alter table dealer_outstanding disable trigger dealer_outstanding_append_only`;
      await tx`delete from dealer_terms where account_id in (${customers})`;
      await tx`delete from dealer_outstanding where account_id in (${customers})`;
      await tx`alter table dealer_terms enable trigger dealer_terms_append_only`;
      await tx`alter table dealer_outstanding enable trigger dealer_outstanding_append_only`;
      await tx`set local session_replication_role = replica`;
      const orders = tx`select id from sales_orders where so_no like 'EXPLO/%'`;
      await tx`delete from dispatches where sales_order_id in (${orders})`;
      await tx`delete from customer_loans where sales_order_id in (${orders})`;
      await tx`delete from payment_milestones where sales_order_id in (${orders})`;
      await tx`delete from sales_order_lines where sales_order_id in (${orders})`;
      await tx`delete from sales_orders where so_no like 'EXPLO/%'`;
      await tx`delete from quotes where quote_no like 'EXPLO/%'`;
      await tx`delete from opportunities where account_id in (${customers})`;
      await tx`delete from account_entities where account_id in (${customers})`;
      await tx`delete from accounts where name like 'EXPLO %'`;
    }),
  );
  await emptyTally();
}

async function emptyTally(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const connectors = tx`select id from tally_connectors where name = 'EXPLO connector'`;
      await tx`delete from reconciliation_links where tally_voucher_id in
                 (select id from tally_vouchers where connector_id in (${connectors}))`;
      await tx`delete from tally_vouchers where connector_id in (${connectors})`;
      await tx`delete from tally_ledgers where connector_id in (${connectors})`;
      await tx`delete from tally_cursors where connector_id in (${connectors})`;
      await tx`delete from tally_connectors where name = 'EXPLO connector'`;
    }),
  );
}

/** How many confirmed orders still have goods to send, for the views; the rest are closed. */
const SENDING = 1600;

/**
 * What the views of `/orders` read beside the orders: three lines each, and for the orders still to
 * send a payment before dispatch (open in one of five), a loan (one of eight, half of them not
 * sanctioned), stock short in one of ten and a dispatch ready in one of ten.
 */
async function fillForViews(by: string): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update sales_orders set state = 'closed'
                where so_no like 'EXPLO/%' and state = 'confirmed'
                  and id not in (select id from sales_orders where so_no like 'EXPLO/%' and state = 'confirmed'
                                  order by right(so_no, 2), id limit ${SENDING})`;
      await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku, description,
                 unit, qty, unit_price, taxable_value, cgst, sgst, igst, tax_rate_id, tax_rate_pct, line_total, qty_backordered)
               select app.uuid_v7(), so.entity_id, so.id, g, app.uuid_v7(), 'SKU', 'EXPLO line ' || g, 'nos', 2,
                      0, 0, 0, 0, 0, app.uuid_v7(), 0, 0,
                      case when g = 1 and so.state = 'confirmed' and so.rn % 10 = 0 then 1 else 0 end
                 from (select *, row_number() over (order by id) as rn from sales_orders where so_no like 'EXPLO/%') so,
                      generate_series(1, 3) g`;
      const sending = tx`(select *, row_number() over (order by id) as rn from sales_orders
                           where so_no like 'EXPLO/%' and state = 'confirmed') so`;
      await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount, paid_amount,
                 due_rule, state, created_by)
               select app.uuid_v7(), so.entity_id, so.id, 1, 'before', 'Before dispatch', 100,
                      case when so.rn % 5 = 0 then 0 else 100 end, 'before_dispatch',
                      case when so.rn % 5 = 0 then 'pending' else 'paid' end, ${by} from ${sending}`;
      await tx`insert into customer_loans (id, entity_id, account_id, sales_order_id, lender_name, amount, state,
                 gates_json, sanctioned_amount, sanctioned_at, created_by)
               select app.uuid_v7(), so.entity_id, so.account_id, so.id, 'EXPLO lender', 100,
                      case when so.rn % 16 = 0 then 'applied' else 'sanctioned' end, '{"dispatch": "sanctioned"}',
                      case when so.rn % 16 = 0 then null else 100 end, case when so.rn % 16 = 0 then null else now() end,
                      ${by} from ${sending} where so.rn % 8 = 0`;
      await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id, state,
                 consignment_value, created_by)
               select app.uuid_v7(), so.entity_id, 800000 + so.rn, 'delivery', so.id, app.uuid_v7(), 'ready', 100, ${by}
                 from ${sending} where so.rn % 10 = 3`;
      await tx`analyze sales_orders`;
      await tx`analyze sales_order_lines`;
      await tx`analyze payment_milestones`;
      await tx`analyze customer_loans`;
      await tx`analyze dispatches`;
    }),
  );
}

/** More dealers of company 2, up to `count` in all: terms, a figure and nine orders each. */
async function fillDealers(count: number, by: string): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into accounts (id, type, name, created_by)
               select app.uuid_v7(), 'dealer', 'EXPLO dealer ' || lpad(g::text, 4, '0'), ${by}
                 from generate_series(${DEALERS + 1}::int, ${count}::int) g`;
      const added = tx`select id, name from accounts
                        where name like 'EXPLO dealer %' and name > ${`EXPLO dealer ${String(DEALERS).padStart(4, '0')}`}`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
               select app.uuid_v7(), a.id, ${ENTITY}, ${by}, ${by} from (${added}) a`;
      await tx`insert into dealer_terms (id, entity_id, account_id, credit_limit, credit_days, created_by)
               select app.uuid_v7(), ${ENTITY}, a.id, 6000 + 1000 * (right(a.name, 1))::int, 30, ${by}
                 from (${added}) a`;
      await tx`insert into dealer_outstanding (id, entity_id, account_id, outstanding, as_of, entered_by)
               select app.uuid_v7(), ${ENTITY}, a.id, 5000, current_date - g, ${by}
                 from (${added}) a, generate_series(1, 5) g`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, confirmed_at, confirmed_by,
                 subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
               select app.uuid_v7(), ${ENTITY}, 'EXPLO/M/' || right(a.name, 4) || '/' || g, '2026-27', a.id, 'dealer',
                      (select id from price_tiers where code = 'dealer'), '08', 'intra',
                      case when g % 2 = 0 then 'confirmed' else 'draft' end,
                      case when g % 2 = 0 then now() end, case when g % 2 = 0 then ${by}::uuid end,
                      1000, 90, 90, 0, 180, 0, 1180, ${by}
                 from (${added}) a, generate_series(1, 9) g`;
      await tx`analyze accounts`;
      await tx`analyze account_entities`;
      await tx`analyze dealer_terms`;
      await tx`analyze dealer_outstanding`;
      await tx`analyze sales_orders`;
    }),
  );
}

/** The company's Tally books: a ledger of each dealer and ten sales vouchers in it. */
async function fillTally(by: string): Promise<void> {
  const connector = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into tally_connectors (id, name, key_sealed, key_hint, created_by)
               values (${connector}, 'EXPLO connector', '{}'::jsonb, 'ab12', ${by})`;
      await tx`insert into tally_cursors (id, entity_id, tally_company, last_alter_id, connector_id)
               values (${newId()}, ${ENTITY}, 'EXPLO books', 9, ${connector})`;
      // Half the dealers are known by their GSTIN, half by name.
      await tx`update accounts set gstin = '08EXPLO' || right(name, 4) || 'F1Z5'
                where name like 'EXPLO dealer %' and right(name, 1)::int % 2 = 0`;
      await tx`insert into tally_ledgers (id, entity_id, tally_company, connector_id, guid, alter_id, name,
                 gstin, parent, opening_balance, closing_balance, as_of, received_at, updated_at)
               select app.uuid_v7(), ${ENTITY}, 'EXPLO books', ${connector}, 'EXPLO ' || a.id, 1, a.name,
                      a.gstin, 'Sundry Debtors', 0, -5000, current_date, now(), now()
                 from accounts a where a.name like 'EXPLO dealer %'`;
      await tx`insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id, type,
                 type_name, voucher_no, voucher_date, party_name, party_gstin, amount, is_cancelled, is_optional,
                 payload_json, state, state_changed_at, received_at, updated_at)
               select app.uuid_v7(), ${ENTITY}, 'EXPLO books', ${connector}, 'EXPLO ' || a.id || g, 1, 'sales',
                      'Sales', 'EXPLO/' || right(a.name, 4) || '/' || g, current_date - 5 * g, a.name, a.gstin, 1180,
                      false, false, '{}'::jsonb, 'received', now(), now(), now()
                 from accounts a, generate_series(1, 10) g where a.name like 'EXPLO dealer %'`;
      // One confirmed order of each dealer is linked to its newest sale.
      await tx`insert into reconciliation_links (id, entity_id, tally_voucher_id, voucher_alter_id,
                 sales_order_id, ref_type, ref_id, method, applied, created_by)
               select app.uuid_v7(), ${ENTITY}, v.id, 1, o.id, 'sales_order', o.id, 'manual', 0, ${by}
                 from accounts a
                 join tally_vouchers v on v.guid = 'EXPLO ' || a.id || 1
                 join lateral (select so.id from sales_orders so
                                where so.account_id = a.id and so.state = 'confirmed' limit 1) o on true
                where a.name like 'EXPLO dealer %'`;
      await tx`analyze reconciliation_links`;
      await tx`analyze tally_ledgers`;
      await tx`analyze tally_vouchers`;
    }),
  );
}

/** Runs a measurement; a statement the application's own limit of 30 s cancels is printed as such. */
async function withinLimit(label: string, measure: () => Promise<void>): Promise<void> {
  try {
    await measure();
  } catch (error) {
    const cause = error instanceof Error ? error.cause : undefined;
    if (!(cause instanceof Error) || !cause.message.includes('statement timeout')) throw error;
    process.stdout.write(`\n=== ${label} ===\nCancelled by the 30 s statement timeout\n`);
  }
}

/** `/dealer-credit` by how the dealers stand: its two reads, and the whole answer by the clock. */
async function explainStandings(what: string, principal: Principal): Promise<void> {
  const scope = { entityIds: [ENTITY] };
  await withinLimit(`the dealers' positions, ${what}`, () =>
    explainSql(`the dealers' positions, ${what}`, principal, () => dealerPositionsSql(scope)),
  );
  await explainSql(`their held orders, ${what}`, principal, () => heldByDealerSql(scope));
  for (const [label, input] of [
    ['who needs a call', {}],
    ['all, by name', { view: 'all', sort: { column: 'name', direction: 'asc' } }],
    ['one searched', { view: 'all', q: 'dealer 0042' }],
  ] as const) {
    const name = `the whole answer, ${label}, ${what}`;
    await withinLimit(name, async () => {
      const started = performance.now();
      const page = await asPrincipal(principal, (ctx) =>
        listDealerStandings(ctx, { entityId: ENTITY, ...input }),
      );
      process.stdout.write(
        `\n=== ${name} ===\n${JSON.stringify(page.counts)}\nWall time: ${(performance.now() - started).toFixed(0)} ms\n`,
      );
    });
  }
  const [dealer] = await asMigrator(
    (m) => m<{ id: string }[]>`select id from accounts where name = 'EXPLO dealer 0042'`,
  );
  const accountId = dealer?.id ?? '';
  await explainSql(`one dealer's position, ${what}`, principal, () =>
    dealerPositionsSql({ ...scope, accountId }),
  );
  await explainSql(`one dealer's held orders, ${what}`, principal, () =>
    heldOrdersOfSql(ENTITY, accountId),
  );
}

async function main(): Promise<void> {
  await prepareDatabase();
  await cleanUp();
  const team = await createTestTeam(ENTITY, 'explain orders team');
  const lc = await createTestPrincipal('tele_caller_lc', [ENTITY], { teamId: team });
  // A Store Manager reads no payments: the gate asks whether they read the order.
  const store = await createTestPrincipal('store_manager', [ENTITY], { teamId: team });
  const other = await createTestPrincipal('tele_caller_lc', [ENTITY], { teamId: team });
  const exec = await createTestPrincipal('executive');
  const gm = await createTestPrincipal('general_manager', [ENTITY]);
  const accounts = await createTestPrincipal('accounts', [ENTITY]);
  const lead = await createTestPrincipal('sales_team_lead', [ENTITY], { teamId: team });
  const list = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const [pipeline] = await tx<{ id: string; stage: string }[]>`
        select p.id, (select s.id from pipeline_stages s where s.pipeline_id = p.id
                       order by s.position limit 1) as stage
          from pipelines p where p.key = 'farmer_pumps' and p.entity_id is null`;
      if (!pipeline) throw new Error('no farmer_pumps pipeline');
      const tier = tx`(select id from price_tiers where code = 'dealer')`;
      await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
               values (${list}, ${tier}, ${ENTITY}, ${9400 + Math.floor(Math.random() * 1e5)},
                       '2090-01-01', now())`;
      await tx`insert into accounts (id, type, name, created_by)
               select app.uuid_v7(), 'farm', 'EXPLO customer ' || g, ${exec.id}
                 from generate_series(1, ${LEADS}::int) g`;
      await tx`insert into accounts (id, type, name, created_by)
               select app.uuid_v7(), 'dealer', 'EXPLO dealer ' || lpad(g::text, 4, '0'), ${exec.id}
                 from generate_series(1, ${DEALERS}::int) g`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
               select app.uuid_v7(), a.id, ${ENTITY},
                      case when row_number() over (order by a.id) <= ${MINE} then ${lc.id}::uuid
                           else ${other.id}::uuid end,
                      ${team}, ${exec.id}
                 from accounts a where a.name like 'EXPLO %'`;
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id, created_by)
               select app.uuid_v7(), ${ENTITY}, ae.account_id, ${pipeline.id}, ${pipeline.stage},
                      ae.owner_id, ae.team_id, ${exec.id}
                 from account_entities ae join accounts a on a.id = ae.account_id
                where a.name like 'EXPLO customer %'`;
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id,
                 price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, state,
                 accepted_via, signed_file_id, subtotal, cgst, sgst, igst, tax_total, round_off,
                 grand_total, created_by)
               select app.uuid_v7(), ${ENTITY}, 'EXPLO/Q/' || row_number() over (order by o.id),
                      '2026-27', o.id, o.account_id, ${tier}, ${list}, 'none', '08', 'intra',
                      now() + interval '15 days', 'accepted', 'whatsapp_reply', null,
                      1000, 90, 90, 0, 180, 0, 1180, ${exec.id}
                 from opportunities o
                where o.account_id in (select id from accounts where name like 'EXPLO customer %')`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id,
                 tier_id, price_list_id, place_of_supply_state, supply_kind, state, confirmed_at,
                 confirmed_by, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total,
                 created_at, created_by)
               select app.uuid_v7(), ${ENTITY}, 'EXPLO/L/' || row_number() over (order by q.id),
                      '2026-27', q.id, q.opportunity_id, q.account_id, ${tier}, ${list}, '08',
                      'intra', 'confirmed', now(), ${exec.id}, 1000, 90, 90, 0, 180, 0, 1180,
                      now() - (row_number() over (order by q.id) || ' minutes')::interval, ${exec.id}
                 from quotes q where q.quote_no like 'EXPLO/Q/%'`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, tier_id, price_list_id,
                 place_of_supply_state, supply_kind, state, confirmed_at, confirmed_by, cancel_reason,
                 subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_at, created_by)
               with d as (
                 select id, row_number() over (order by id) as rn from accounts
                  where name like 'EXPLO dealer %')
               select app.uuid_v7(), ${ENTITY}, 'EXPLO/D/' || lpad(g::text, 6, '0'), '2026-27',
                      d.id, ${tier}, ${list}, '08', 'intra',
                      (array['draft', 'confirmed', 'confirmed', 'cancelled'])[1 + g % 4],
                      case when g % 4 in (1, 2) then now() - (g || ' minutes')::interval end,
                      case when g % 4 in (1, 2) then ${exec.id}::uuid end,
                      case when g % 4 = 3 then 'made up' end,
                      1000, 90, 90, 0, 180, 0, 1180, now() - (g || ' minutes')::interval, ${exec.id}
                 from generate_series(1, ${DEALER_ORDERS}::int) g
                 join d on d.rn = 1 + (g % ${DEALERS})`;
      // One draft in a hundred is held for credit.
      await tx`update sales_orders set credit_held_at = created_at, credit_hold_reason = 'credit_limit_missing',
                      credit_hold_json = '{}'::jsonb
                where so_no like 'EXPLO/D/%00' and state = 'draft'`;
      await tx`insert into dealer_terms (id, entity_id, account_id, credit_limit, credit_days, created_by)
               select app.uuid_v7(), ${ENTITY}, a.id, 100000, 30, ${exec.id}
                 from accounts a, generate_series(1, 3) g where a.name like 'EXPLO dealer %'`;
      await tx`insert into dealer_outstanding (id, entity_id, account_id, outstanding, as_of, entered_by)
               select app.uuid_v7(), ${ENTITY}, a.id, 5000, current_date - g, ${exec.id}
                 from accounts a, generate_series(1, 5) g where a.name like 'EXPLO dealer %'`;
      await tx`analyze sales_orders`;
      await tx`analyze accounts`;
      await tx`analyze account_entities`;
      await tx`analyze dealer_terms`;
      await tx`analyze dealer_outstanding`;
    }),
  );

  const firstPage = { limit: 50 };
  await explain('/orders, Executive, company 2', exec, (ctx) =>
    salesOrderListQuery({ ...ctx, entityIds: [ENTITY] }, { ...firstPage, entityId: ENTITY }),
  );
  await explain('/orders, Executive, every company', exec, (ctx) =>
    salesOrderListQuery(ctx, firstPage),
  );
  await explain('/orders, General Manager, company 2, confirmed', gm, (ctx) =>
    salesOrderListQuery(ctx, { ...firstPage, entityId: ENTITY, state: 'confirmed' }),
  );
  await explain('/orders, Accounts, company 2, held for credit', accounts, (ctx) =>
    salesOrderListQuery(ctx, { ...firstPage, entityId: ENTITY, heldForCredit: true }),
  );
  await explain("/orders, Sales Team Lead, one company's read of All companies", lead, (ctx) =>
    salesOrderListQuery(ctx, firstPage),
  );
  await explain('/orders, Lead Converter (own leads and dealers), company 2', lc, (ctx) =>
    salesOrderListQuery(ctx, { ...firstPage, entityId: ENTITY }),
  );
  // RPT-03: an order by its number, in ⌘K and on /orders (candidates from app.order_search_ids()).
  await explain('⌘K, an order number typed whole, Executive', exec, (ctx) =>
    orderSearchQuery(ctx, { q: 'EXPLO/D/009001', limit: 8 }),
  );
  await explain('⌘K, the last digits of a number, General Manager', gm, (ctx) =>
    orderSearchQuery(ctx, { q: '9001', limit: 8 }),
  );
  await explain('⌘K, a number, Lead Converter (own leads and dealers)', lc, (ctx) =>
    orderSearchQuery(ctx, { q: 'EXPLO/D/0000', limit: 8 }),
  );
  await explain('/orders searched by number, Executive, company 2', exec, (ctx) =>
    salesOrderListQuery(
      { ...ctx, entityIds: [ENTITY] },
      { ...firstPage, entityId: ENTITY, q: 'EXPLO/L/1' },
    ),
  );
  // The same screen and search for a dispatcher, without a price.
  const im = await createTestPrincipal('inventory_manager', [ENTITY]);
  const nothing = {
    p_entity: 'null::smallint',
    p_state: 'null::text',
    p_held: 'false',
    v_pattern: 'null::text',
    p_before_id: 'null::uuid',
    p_before: 'null::timestamptz',
    v_limit: '51',
  };
  const four = `'{1,2,3,4}'::int[]`;
  await explainSql('/orders without prices, Inventory Manager, company 2', im, () =>
    orderPageQuery({ ...firstPage, entityId: ENTITY }),
  );
  await explainDefiner('its page, four companies', 'order_page_without_prices', {
    ...nothing,
    v_entities: four,
  });
  await explainDefiner('its page, deep in the list', 'order_page_without_prices', {
    ...nothing,
    v_entities: four,
    p_before_id: `'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid`,
    p_before: `'${new Date(Date.now() - 15_000 * 60_000).toISOString()}'::timestamptz`,
  });
  await explainDefiner(
    'its page, held for credit (none of the made-up orders is)',
    'order_page_without_prices',
    {
      ...nothing,
      v_entities: four,
      p_held: 'true',
    },
  );
  await explainDefiner('its page, a part of a number', 'order_page_without_prices', {
    ...nothing,
    v_entities: four,
    v_pattern: `'%EXPLO/D/0090%'`,
  });
  await explainDefiner('its search, a number typed whole', 'order_search_without_prices', {
    v_entities: four,
    v_pattern: `'%EXPLO/D/009001%'`,
    p_text: `'EXPLO/D/009001'`,
    p_limit: '8',
  });
  const [dealer] = await asMigrator(
    (m) => m<{ id: string }[]>`select id from accounts where name = 'EXPLO dealer 0001'`,
  );
  await explainText(
    "Account 360's orders of a dealer, Executive",
    exec,
    `select so.id, so.so_no from sales_orders so join accounts a on a.id = so.account_id
      where so.account_id = '${dealer?.id ?? ''}' and so.entity_id = ${String(ENTITY)}
      order by so.created_at desc, so.id desc limit 20`,
  );
  // The same page for whoever sends the goods, without a price.
  await explainDefiner("a dealer's newest orders without prices", 'account_orders_without_prices', {
    p_account: `'${dealer?.id ?? ''}'::uuid`,
    p_entity: `${String(ENTITY)}::smallint`,
    v_entities: four,
    p_limit: '20',
    // The caller's scope, asked of no request here, so it is written in as held.
    "app\\.scope_ok\\('crm\\.account\\.read', ae\\.owner_id, ae\\.team_id": '(true',
  });
  await explainSql(
    "the board's leads that can be won, 200 cards, General Manager",
    gm,
    () => sql`select o.id from opportunities o
               where o.id in (select id from opportunities where entity_id = ${ENTITY} limit 200)
                 and ${leadSoldSql(sql`o.id`)}`,
  );
  await explainText(
    "a duplicates page's order counts, 100 customers, General Manager",
    gm,
    `select account_id, count(*) from sales_orders where account_id in
       (select id from accounts where name like 'EXPLO dealer 00%' limit 100) group by account_id`,
  );
  await explainSql('/dealer-credit, Accounts, company 2', accounts, (ctx) =>
    dealerCreditQuery(ctx, { entityId: ENTITY, limit: 50 }),
  );
  await explainText(
    "a dealer's credit position (the confirmation's exposure), Accounts",
    accounts,
    `select * from app.dealer_credit_position(${String(ENTITY)}::smallint, '${dealer?.id ?? ''}'::uuid, null)`,
  );
  await fillForViews(exec.id);
  for (const [who, principal, entityIds] of [
    ['Executive', exec, [1, 2, 3, 4]],
    ['Sales Team Lead', lead, [ENTITY]],
    ['Lead Converter', lc, [ENTITY]],
    ['Store Manager', store, [ENTITY]],
  ] as const) {
    const scoped = (ctx: RequestContext) => ({ ...ctx, entityIds: [...entityIds] });
    for (const view of ORDER_VIEWS) {
      await explain(`/orders?view=${view}, ${who}`, principal, (ctx) =>
        orderViewQuery(scoped(ctx), ListOrderViewInput.parse({ view }), null),
      );
    }
    await explain(`/orders?show=held, ${who}`, principal, (ctx) =>
      orderViewQuery(scoped(ctx), ListOrderViewInput.parse({ heldForCredit: true }), null),
    );
    const found = await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from accounts where name like 'EXPLO customer %' order by id limit 200`,
    );
    await explain(`/orders?view=all, 200 customers found, ${who}`, principal, (ctx) =>
      orderViewQuery(scoped(ctx), ListOrderViewInput.parse({ view: 'all' }), {
        accounts: found.map((f) => f.id),
        numbers: [],
      }),
    );
    await explainSql(`the counts of the four views, ${who}`, principal, (ctx) =>
      orderViewCountsQuery(scoped(ctx), ListOrderViewInput.parse({}), null),
    );
  }
  // The same views for whoever sends the goods, from their definers.
  for (const view of ORDER_VIEWS) {
    await explainSql(`/orders?view=${view} without prices, Inventory Manager`, im, () =>
      orderViewWithoutPricesQuery(ListOrderViewInput.parse({ view }), null),
    );
  }
  await explainSql('the counts of the four views without prices, Inventory Manager', im, () =>
    orderViewCountsWithoutPricesQuery(ListOrderViewInput.parse({}), null),
  );
  // Who a dealer's order is for: the first dealers by name, and those a search found.
  const dealers = await asMigrator(
    (m) => m<{ id: string }[]>`
      select id from accounts where name like 'EXPLO dealer %' order by id limit 50`,
  );
  for (const [who, principal, entityIds] of [
    ['Executive', exec, [1, 2, 3, 4]],
    ['Sales Team Lead', lead, [ENTITY]],
    ['Lead Converter', lc, [ENTITY]],
  ] as const) {
    const scoped = (ctx: RequestContext) => ({ ...ctx, entityIds: [...entityIds] });
    await explainSql(`/orders/new, the dealers by name, ${who}`, principal, (ctx) =>
      orderDealersQuery(scoped(ctx), null),
    );
    await explainSql(`/orders/new, 50 dealers found, ${who}`, principal, (ctx) =>
      orderDealersQuery(
        scoped(ctx),
        dealers.map((d) => d.id),
      ),
    );
  }
  // Whose quotes and orders a list may be kept to, for whoever reads other people's.
  for (const [who, principal] of [
    ['Executive', exec],
    ['Sales Team Lead', lead],
  ] as const) {
    await explain(`the salespeople to choose from, ${who}`, principal, (ctx) =>
      salespeopleQuery(ctx),
    );
  }
  // One order opened: its History, what is paid and its Papers.
  const [sent] = await asMigrator(
    (m) => m<{ id: string }[]>`
      select d.sales_order_id as id from dispatches d join sales_orders so on so.id = d.sales_order_id
       where so.so_no like 'EXPLO/L/%' limit 1`,
  );
  const opened = { entityId: ENTITY, orderId: sent?.id ?? '' };
  for (const [who, principal] of [
    ['Executive', exec],
    ['Accounts', accounts],
    ['Lead Converter', lc],
  ] as const) {
    await explainSql(`an order's history, ${who}`, principal, () => orderHistoryQuery(opened));
    await explainSql(`an order's paid sum, ${who}`, principal, () => orderPaidQuery(opened));
    await explainSql(`an order's papers, ${who}`, principal, () => orderPapersQuery(opened));
    await explainSql(`the counts beside an order's views, ${who}`, principal, () =>
      orderViewSizesQuery(opened),
    );
  }
  // The question before a cancellation, and the dealer's orders that the form names.
  await explainSql('the stock a cancellation frees', exec, () => orderStockHeldQuery(opened));
  await explainSql('the project a cancellation ends', exec, () => orderProjectQuery(opened));
  await explain("a dealer's orders not confirmed yet, Lead Converter", lc, (ctx) =>
    unconfirmedOrdersQuery(ctx, { entityId: ENTITY, accountId: dealers[0]?.id ?? '' }),
  );
  await explainStandings('200 dealers entered by hand', accounts);
  await fillTally(exec.id);
  await explainStandings("200 dealers in Tally's books", accounts);
  await emptyTally();
  await fillDealers(MANY_DEALERS, exec.id);
  await explainStandings('2,000 dealers entered by hand', accounts);
  await fillTally(exec.id);
  await explainStandings("2,000 dealers in Tally's books", accounts);
  await cleanUp();
  await asMigrator((m) => m`update price_lists set archived_at = now() where id = ${list}`);
}

main()
  .then(() => closeDb())
  .catch(async (error: unknown) => {
    console.error(error);
    await cleanUp().catch(() => undefined);
    await closeDb();
    process.exit(1);
  });
