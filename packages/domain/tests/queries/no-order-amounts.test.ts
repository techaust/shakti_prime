import { newId, ROLE_KEYS, type PermissionGrant, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
  principalFor,
  SWEEP_POOLS,
  withoutIds,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readsNoOrderAmounts } from '../../src/privacy/order-amounts';
import { loadAccount360 } from '../../src/queries/crm/customers';
import { listAccountLoans } from '../../src/queries/crm/loans';
import { readInventoryReportWhole } from '../../src/queries/inventory/reports';
import { listPriceLists } from '../../src/queries/pricing/list-prices';
import { reservationFixture } from '../stock/reservation-fixture';

// Whoever reads no order's amounts is not told them another way (docs/07-security.md §3.2): a
// customer's loans say their state and no amount, and a dealer's credit limit and what they owe are
// refused by policy. And what they do read is whole: every order waiting for stock is named in the
// download, however many there are, and a customer they read through a lead lists its orders.
// Chats are tested in the web app (apps/web/tests/no-order-amounts.test.ts), a delivery's lines in
// dealer-orders-without-prices.test.ts. Every amount is a synthetic test value.

const E = 2;
const WAITING = 501;
const [LOAN, SANCTIONED, LIMIT, OWED] = ['91357.13', '86420.17', '73195.11', '64208.19'];

let manager: Principal;
let exec: Principal;
let lc: Principal;
let dealer: string;
let item: string;
const orders: string[] = [];

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  manager = await createTestPrincipal('inventory_manager', [E]);
  lc = await createTestPrincipal('tele_caller_lc', [E]);
  const f = await reservationFixture(E, lc.id, '302063');
  [dealer, item] = [newId(), newId()];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${dealer}, 'dealer', ${`Waiting ${f.tag}`}, ${lc.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, created_by)
        values (${newId()}, ${dealer}, ${E}, ${lc.id})`;
      await tx`insert into items (id, sku, name, category, hsn)
        values (${item}, ${`WAIT-${item.slice(-8)}`}, 'Waiting pump', 'pump', '8413')`;
      for (let n = 0; n < WAITING; n++) {
        const [id, line] = [newId(), newId()];
        orders.push(id);
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                   place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                   round_off, grand_total, confirmed_at, confirmed_by, created_by)
          values (${id}, ${E}, ${`W${f.tag}/${n}`}, '2098-99', ${dealer}, 'dealer', ${f.tierId}, '08',
                  'intra', 'confirmed', 10, 0, 0, 0, 0, 0, 10, now(), ${lc.id}, ${lc.id})`;
        await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku,
                   description, unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value,
                   cgst, sgst, igst, line_total)
          values (${line}, ${E}, ${id}, 1, ${item}, 'T', 'waiting line', 'nos', 1, 10, '8413',
                  ${f.taxRate}, 12.00, 10, 0, 0, 0, 10)`;
        await tx`insert into reservation_needs (id, entity_id, sales_order_id, sales_order_line_id,
                   item_id, qty_needed, qty_backordered, queued_at)
          values (${newId()}, ${E}, ${id}, ${line}, ${item}, 1, 1, now())`;
      }
      await tx`insert into customer_loans (id, entity_id, account_id, sales_order_id, lender_name,
                 amount, state, sanctioned_amount, sanctioned_at, created_by)
        values (${newId()}, ${E}, ${dealer}, ${orders[0] ?? ''}, 'A test lender', ${LOAN}, 'sanctioned',
                ${SANCTIONED}, now(), ${lc.id})`;
      await tx`insert into dealer_terms (id, entity_id, account_id, credit_limit, credit_days, created_by)
        values (${newId()}, ${E}, ${dealer}, ${LIMIT}, 30, ${lc.id})`;
      await tx`insert into dealer_outstanding (id, entity_id, account_id, outstanding, as_of, entered_by)
        values (${newId()}, ${E}, ${dealer}, ${OWED}, current_date, ${lc.id})`;
    }),
  );
}, 180_000);

afterAll(async () => {
  // Hundreds of waiting orders would push other files' rows off the first page of the reports.
  await asMigrator((m) => m`delete from reservation_needs where item_id = ${item}`);
  await closeDb();
});

const holding = (...permissions: PermissionGrant[]) =>
  createTestPrincipal('store_manager', [E], { permissions });

describe('who reads no order’s amounts', () => {
  it('is, of the people, the Inventory Manager and whoever reads no customer at all', () => {
    const people = ROLE_KEYS.filter((r) => !r.startsWith('agent:') && !r.startsWith('system:'));
    expect(people.filter((role) => readsNoOrderAmounts(principalFor(role))).sort()).toEqual([
      'hr_admin',
      'inventory_manager',
    ]);
  });

  it('goes by the permissions', async () => {
    const every: PermissionGrant = { key: 'crm.account.read', scope: 'entity' };
    expect(readsNoOrderAmounts(await holding(every))).toBe(true);
    expect(readsNoOrderAmounts(await holding({ key: 'crm.account.read', scope: 'own' }))).toBe(
      false,
    );
    expect(readsNoOrderAmounts(await holding(every, { key: 'crm.lead.read', scope: 'own' }))).toBe(
      false,
    );
  });
});

describe('orders waiting for stock', () => {
  it('names every order of the download, past the 500 one read answers', async () => {
    const report = await asPrincipal(manager, (ctx) =>
      readInventoryReportWhole(ctx, { report: 'backorders', entityId: E, filters: {} }, new Date()),
    );
    if (report.report !== 'backorders') throw new Error('another report');
    const mine = report.rows.filter((r) => r.itemId === item);
    expect(mine).toHaveLength(WAITING);
    expect(new Set(mine.map((r) => r.salesOrderId))).toEqual(new Set(orders));
    expect(mine.filter((r) => r.soNo === null)).toEqual([]);
  }, 60_000);
});

describe('a customer read through a lead', () => {
  it('lists its orders for whoever also sends the goods', async () => {
    const store = await createTestPrincipal('store_manager', [E], {
      permissions: [
        ...principalFor('store_manager').permissions,
        { key: 'inventory.dispatch.write', scope: 'entity' },
      ],
    });
    const [account, order] = [newId(), newId()];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into accounts (id, type, name, created_by)
          values (${account}, 'farm', 'Through a lead', ${lc.id})`;
        // Nobody looks after the customer: only the lead shows it.
        await tx`insert into account_entities (id, account_id, entity_id, created_by)
          values (${newId()}, ${account}, ${E}, ${lc.id})`;
        await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, created_by)
          select ${newId()}, ${E}, ${account}, st.pipeline_id, st.id, ${store.id}, ${lc.id}
            from pipeline_stages st where st.kind = 'open' order by st.position, st.id limit 1`;
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, tier_id,
                   place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                   round_off, grand_total, confirmed_at, confirmed_by, created_by)
          select ${order}, ${E}, ${`L/${order.slice(-8)}`}, '2098-99', ${account}, tier_id, '08', 'intra',
                 'confirmed', 10, 0, 0, 0, 0, 0, 10, now(), ${lc.id}, ${lc.id}
            from sales_orders where id = ${orders[0] ?? ''}`;
      }),
    );
    const view = await asPrincipal(store, (ctx) =>
      loadAccount360(ctx, { entityId: E, accountId: account }),
    );
    expect(view.ordersWithoutPrices?.map((o) => o.id)).toEqual([order]);
  });
});

describe('money beside the orders', () => {
  it('a customer’s loans say their state and the order, and no amount', async () => {
    const loans = await asPrincipal(manager, (ctx) =>
      listAccountLoans(ctx, { entityId: E, accountId: dealer }),
    );
    expect(loans).toMatchObject([
      { state: 'sanctioned', lenderName: 'A test lender', amount: null, sanctionedAmount: null },
    ]);
    expect(loans[0]?.soNo).toMatch(/^W/);
    expect(withoutIds(loans)).not.toMatch(/91357|86420/);
    const inFull = await asPrincipal(exec, (ctx) =>
      listAccountLoans(ctx, { entityId: E, accountId: dealer }),
    );
    expect(inFull).toMatchObject([{ amount: LOAN, sanctionedAmount: SANCTIONED }]);
  });

  it('the customer’s page says whether the reader reads leads', async () => {
    for (const [who, reads] of [
      [manager, false],
      [exec, true],
    ] as const) {
      const view = await asPrincipal(who, (ctx) =>
        loadAccount360(ctx, { entityId: E, accountId: dealer }),
      );
      expect(view.readsLeads).toBe(reads);
    }
  });

  it('a dealer’s credit limit and what they owe are refused by policy, on both pools', async () => {
    const seen = async (who: Principal) => {
      const answers = [];
      for (const pool of SWEEP_POOLS) {
        const [row] = (await asPrincipalOn(who, pool, ({ tx }) =>
          tx.execute(sql`
            select (select max(credit_limit)::text from dealer_terms where account_id = ${dealer}) as a,
                   (select max(outstanding)::text from dealer_outstanding where account_id = ${dealer}) as b`),
        )) as unknown as { a: string | null; b: string | null }[];
        answers.push([row?.a, row?.b]);
      }
      expect(answers[1]).toEqual(answers[0]);
      return answers[0];
    };
    const reads: readonly string[] = [
      'accounts',
      'agent:chief',
      'agent:sizing',
      'executive',
      'general_manager',
      'project_manager',
    ];
    for (const role of ROLE_KEYS) {
      expect({ role, seen: await seen(await createTestPrincipal(role, [E])) }).toEqual({
        role,
        seen: reads.includes(role) ? [LIMIT, OWED] : [null, null],
      });
    }
    // Whoever enters the credit reads it, whether or not they read leads.
    const enters = await holding(
      { key: 'crm.account.read', scope: 'entity' },
      { key: 'sales.credit.write', scope: 'entity' },
    );
    expect(await seen(enters)).toEqual([LIMIT, OWED]);
  });

  it('the price lists are refused, and give no row on either pool', async () => {
    await expect(asPrincipal(manager, (ctx) => listPriceLists(ctx))).rejects.toMatchObject({
      code: 'forbidden',
    });
    const [list, tier] = [newId(), newId()];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into price_tiers (id, code, name) values (${tier}, ${`none_${tier.slice(-8)}`}, 'No amounts')`;
        await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from)
          values (${list}, ${tier}, ${E}, 1, '2026-04-01')`;
        await tx`insert into price_list_items (id, price_list_id, item_id, price, created_by)
          values (${newId()}, ${list}, ${item}, ${LIMIT}, ${exec.id})`;
      }),
    );
    for (const pool of SWEEP_POOLS) {
      const seen = async (who: Principal) =>
        (await asPrincipalOn(who, pool, ({ tx }) =>
          tx.execute(sql`
            select (select count(*)::int from price_lists where id = ${list}) as lists,
                   (select count(*)::int from price_list_items where price_list_id = ${list}) as items`),
        )) as unknown as unknown[];
      expect([...(await seen(manager))]).toEqual([{ lists: 0, items: 0 }]);
      expect([...(await seen(exec))]).toEqual([{ lists: 1, items: 1 }]);
    }
  });

  it('a customer’s page does not name the price tier', async () => {
    await asMigrator(
      (m) =>
        m`update accounts set tier_id = (select id from price_tiers where code = 'retail') where id = ${dealer}`,
    );
    const page = (who: Principal) =>
      asPrincipal(who, (ctx) => loadAccount360(ctx, { entityId: E, accountId: dealer }));
    expect((await page(manager)).account.tierName).toBeNull();
    expect((await page(exec)).account.tierName).not.toBeNull();
  });
});
