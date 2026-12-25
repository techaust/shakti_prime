// The plans of what fu-goods-and-money reads, at volume (docs/runs/phase7/fu-goods-and-money.md):
// `pnpm --filter @shakti/domain exec tsx tests/spike/goods-money-explain.ts`.
// Fills company 1 with 30,000 confirmed orders on 10,000 made-up customers, 2,000 of them dealers
// (accounts named `GMX/`): four in ten closed, three invoiced, two delivered whole and one confirmed,
// and three in a hundred cancelled. Each sent one has its sale matched, and all but one in ten of the
// invoiced a receipt; a receipt in fifty leaves money over, every cancelled order had one, three in a
// hundred orders had goods credited and half of those their credit note. Prints
// `EXPLAIN (ANALYZE, BUFFERS)` of each statement and each read's times over 100 runs (p50, p95,
// longest) against NFR-01's 300 ms: the lists and counts of money to give back and of the credit notes
// to write, Tally work's counts, Accounts' Home, the orders a record may be matched to, one order's
// money, the platform's morning list and the dealers judged at once. Removes what it made at the end.
// Local database only (prepareDatabase refuses any other host). Not part of CI.
import type { Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
  principalFor,
} from '@shakti/db/testing';
import {
  countMoneyToGiveBack,
  listMoneyToGiveBack,
  readOrderMoney,
} from '../../src/queries/finance/give-back';
import {
  countCreditNotesDue,
  listCreditNotesDue,
  readOrderGoodsCredited,
} from '../../src/queries/finance/goods-credited';
import { readOrderPayments } from '../../src/queries/finance/order-payments';
import { readOrdersToFollow } from '../../src/queries/finance/orders-to-follow';
import { searchReconOrders } from '../../src/queries/finance/reconciliation';
import { readTallyWorkCounts } from '../../src/queries/finance/tally-work';
import { homeMoneyWork } from '../../src/queries/home/accounts';
import { listDealerCredit } from '../../src/queries/sales/dealer-credit';
import { removeLeads, seedOrders, seedOwners, timed } from './finance-volume';
import { explainQuery } from './job-costs-explain';

const ACCOUNTS = 10_000;
const DEALERS = 2_000;
const ORDERS = 30_000;
const MARK = 'GMX/';

async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const orders = tx`select id from sales_orders where so_no like ${`${MARK}%`}`;
      for (const table of [
        'order_money_settlements',
        'order_goods_credited',
        'payments',
        'reconciliation_links',
        'payment_milestones',
      ]) {
        await tx`delete from ${tx(table)} where sales_order_id in (${orders})`;
      }
      await tx`delete from sales_orders where so_no like ${`${MARK}%`}`;
      await removeLeads(tx, MARK);
      await tx`delete from tally_vouchers where voucher_no like ${`${MARK}%`}`;
      await tx`delete from tally_connectors where name like ${`${MARK}%`}`;
      await tx`delete from principals where display_name like ${`${MARK}%`} and kind = 'system'`;
      const accounts = tx`select id from accounts where name like ${`${MARK}%`}`;
      await tx`delete from dealer_terms where account_id in (${accounts})`;
      await tx`delete from account_entities where account_id in (${accounts})`;
      await tx`delete from accounts where name like ${`${MARK}%`}`;
    }),
  );
}

async function seed(by: string, owners: readonly Principal[]): Promise<void> {
  await remove();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`
        insert into accounts (id, type, name, created_by)
        select app.uuid_v7(), case when g <= ${DEALERS} then 'dealer' else 'farm' end,
               ${MARK} || g, ${by}
          from generate_series(1, ${ACCOUNTS}::int) g`;
      await seedOrders(tx, {
        entityId: 1,
        accounts: MARK,
        prefix: MARK,
        orders: ORDERS,
        beforeDays: 0,
        everyMinutes: 17,
        owners,
        by,
      });
      await tx`
        insert into dealer_terms (id, entity_id, account_id, credit_limit, credit_days, created_by)
        select app.uuid_v7(), 1, a.id, 200000, 30, ${by}
          from accounts a where a.name like ${`${MARK}%`} and a.type = 'dealer'`;
      await tx`
        update sales_orders so set state = q.state, state_changed_at = so.confirmed_at,
               cancel_reason = case when q.state = 'cancelled' then 'Not needed' end
          from (select id, case when n % 100 < 3 then 'cancelled' when n % 10 < 4 then 'closed'
                                when n % 10 < 7 then 'invoiced' when n % 10 < 9 then 'dispatched'
                                else 'confirmed' end as state
                  from (select id, row_number() over (order by confirmed_at) as n
                          from sales_orders where so_no like ${`${MARK}%`}) x) q
         where q.id = so.id`;
      // A dealer pays 30 days after the invoice, everybody else half and half.
      await tx`
        insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                                        paid_amount, due_rule, due_days, due_on, state, created_by)
        select app.uuid_v7(), 1, so.id, k.seq, k.key, k.label, k.amount,
               case when p.paid then k.amount else 0 end, k.rule, k.days,
               case when p.paid then so.confirmed_at::date end,
               case when p.paid then 'paid' when so.state = 'cancelled' then 'cancelled'
                    else 'pending' end, ${by}
          from sales_orders so
          join (values ('dealer', 1, 'credit', 'On credit', 10000, 'days_after_invoice', 30),
                       ('farm', 1, 'advance', 'Advance', 5000, 'on_confirmation', null),
                       ('farm', 2, 'balance', 'Balance', 5000, 'before_dispatch', null))
                 as k(type, seq, key, label, amount, rule, days) on k.type = so.account_type
         cross join lateral (select so.state = 'closed' or k.key = 'advance' as paid) p
         where so.so_no like ${`${MARK}%`}`;
      const connector = (await tx<{ id: string }[]>`select app.uuid_v7() as id`)[0]?.id ?? '';
      await tx`insert into principals (id, kind, display_name)
               values (${connector}, 'system', ${`${MARK} connector`})`;
      await tx`insert into tally_connectors (id, name, key_sealed, key_hint, created_by)
        values (${connector}, ${`${MARK} connector`}, ${tx.json({ v: 1 })}, 'gmx1', ${by})`;
      await tx`drop table if exists volume_records`;
      await tx`
        create temporary table volume_records on commit drop as
        select app.uuid_v7() as voucher_id, app.uuid_v7() as link_id, so.id as order_id,
               so.account_id, so.confirmed_at as at, k.type, k.amount,
               case when k.type = 'receipt' and n.n % 50 = 7 then 500 else 0 end as over,
               case when k.type = 'credit_note' then 2500 else 0 end as credit_over,
               row_number() over () as alter_id
          from (select id, row_number() over (order by confirmed_at) as n
                  from sales_orders where so_no like ${`${MARK}%`}) n
          join sales_orders so on so.id = n.id
          join (values ('sales', 10000), ('receipt', 10500), ('credit_note', 2500))
                 as k(type, amount)
            on case k.type when 'sales' then so.state in ('closed', 'invoiced')
                           when 'receipt' then so.state in ('closed', 'cancelled')
                                               or so.state = 'invoiced' and n.n % 10 <> 4
                           else n.n % 100 between 20 and 22 and n.n % 200 < 100 end`;
      await tx`
        insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id, type,
                                    type_name, voucher_no, voucher_date, party_name, amount,
                                    is_cancelled, is_optional, payload_json, state,
                                    state_changed_at, received_at, updated_at)
        select r.voucher_id, 1, ${`${MARK} Tally`}, ${connector}, ${MARK} || r.alter_id, r.alter_id,
               r.type, 'Record', ${MARK} || r.alter_id, r.at::date, 'Party', r.amount, false, false,
               '{}'::jsonb, 'linked', r.at, r.at, r.at
          from volume_records r`;
      await tx`
        insert into reconciliation_links (id, entity_id, tally_voucher_id, voucher_alter_id,
                                          sales_order_id, ref_type, ref_id, method, applied, over,
                                          credit_over, created_by, created_at)
        select r.link_id, 1, r.voucher_id, r.alter_id, r.order_id, 'sales_order', r.order_id,
               'buyer_order_no',
               case when r.type = 'sales' then 0 else r.amount - r.over - r.credit_over end,
               r.over, r.credit_over, ${by}, r.at
          from volume_records r`;
      await tx`
        insert into payments (id, entity_id, account_id, sales_order_id, payment_milestone_id,
                              tally_voucher_id, reconciliation_link_id, source, amount, paid_on,
                              created_by, created_at)
        select app.uuid_v7(), 1, r.account_id, r.order_id, pm.id, r.voucher_id, r.link_id,
               'tally_receipt', pm.amount, r.at::date, ${by}, r.at
          from volume_records r
          join payment_milestones pm on pm.sales_order_id = r.order_id and pm.state = 'paid'
         where r.type = 'receipt'`;
      await tx`
        insert into order_goods_credited (id, entity_id, sales_order_id, return_id, amount,
                                          created_by, created_at)
        select app.uuid_v7(), 1, n.id, app.uuid_v7(), 2500, ${by}, n.at
          from (select id, confirmed_at as at, row_number() over (order by confirmed_at) as n
                  from sales_orders where so_no like ${`${MARK}%`}) n
         where n.n % 100 between 20 and 22`;
      // One in three of the sums owed back is settled.
      await tx`
        insert into order_money_settlements (id, entity_id, sales_order_id, amount, note, created_by)
        select app.uuid_v7(), 1, r.order_id, r.over, 'Sent back to the bank', ${by}
          from volume_records r where r.over > 0 and r.alter_id % 3 = 0`;
      await tx`analyze accounts, account_entities, dealer_terms, opportunities, quotes, sales_orders,
                       payment_milestones, tally_vouchers, reconciliation_links, payments,
                       order_goods_credited, order_money_settlements`;
    }),
  );
}

async function main(): Promise<void> {
  await prepareDatabase();
  const accounts = principalFor('accounts', [1], {
    id: (await createTestPrincipal('accounts', [1])).id,
  });
  const exec = principalFor('executive', [1], {
    id: (await createTestPrincipal('executive', [1])).id,
  });
  const workers = principalFor('system:workers', [1], {
    id: (await createTestPrincipal('system:workers', [1])).id,
  });
  await seed(accounts.id, await seedOwners(1, 4));
  const [rows] = await asMigrator(
    (m) => m<Record<string, number>[]>`
      select (select count(*)::int from sales_orders where entity_id = 1) as orders,
             (select count(*)::int from reconciliation_links where entity_id = 1) as links,
             (select count(*)::int from order_money_back where entity_id = 1) as back,
             (select count(*)::int from order_credit_notes_due where entity_id = 1) as notes`,
  );
  process.stdout.write(`\nrows of company 1: ${JSON.stringify(rows)}\n`);
  const [one] = await asMigrator(
    (m) => m<{ id: string }[]>`
      select sales_order_id as id from order_credit_notes_due where entity_id = 1 limit 1`,
  );
  const orderId = one?.id ?? '';
  const now = new Date();
  const reads: [string, Principal, (ctx: RequestContext) => Promise<unknown>][] = [
    ['money to give back, first page', accounts, (c) => listMoneyToGiveBack(c, { entityId: 1 })],
    [
      'money to give back, searched',
      accounts,
      (c) => listMoneyToGiveBack(c, { entityId: 1, q: `${MARK}77` }),
    ],
    ['money to give back, counted', accounts, (c) => countMoneyToGiveBack(c, 1)],
    ['credit notes to write, first page', accounts, (c) => listCreditNotesDue(c, { entityId: 1 })],
    ['credit notes to write, counted', accounts, (c) => countCreditNotesDue(c, 1)],
    ["Tally work's counts", accounts, (c) => readTallyWorkCounts(c, { entityId: 1 }, now)],
    ["Accounts' Home", accounts, (c) => homeMoneyWork(c, now)],
    ["one order's money", accounts, (c) => readOrderMoney(c, { entityId: 1, orderId })],
    [
      "one order's credited goods",
      accounts,
      (c) => readOrderGoodsCredited(c, { entityId: 1, orderId }),
    ],
    ["one order's payments", exec, (c) => readOrderPayments(c, { entityId: 1, orderId })],
    [
      'the orders a record may name',
      accounts,
      (c) => searchReconOrders(c, { entityId: 1, q: `${MARK}77` }),
    ],
    ['the dealers, judged at once', accounts, (c) => listDealerCredit(c, { entityId: 1 }, now)],
    [
      "the platform's morning list, first page",
      workers,
      (c) => readOrdersToFollow(c, { entityId: 1, afterId: null }),
    ],
  ];
  const only = process.argv[2];
  for (const [label, who, read] of reads) {
    if (only !== undefined && !label.includes(only)) continue;
    await explainQuery(label, who, true, read);
    await timed(label, who, true, read);
  }
  await remove();
  await closeDb();
}

await main();
