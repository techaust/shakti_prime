import {
  newId,
  ROLE_KEYS,
  type BackordersDto,
  type PermissionGrant,
  type Principal,
  type RoleKey,
} from '@shakti/contracts';
import { loadUserGrants } from '@shakti/db/grants';
import {
  asMigrator,
  asPrincipal,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  createTestVoicePrincipal,
  inLetters,
  principalFor,
  SWEEP_POOLS,
  withoutIds,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolvePrincipalFromGrants } from '../../src/auth/resolve-principal';
import { departDispatch, pickDispatch, readyDispatch } from '../../src/commands/inventory/dispatch';
import { extendReservation } from '../../src/commands/inventory/reservations';
import { createReturn } from '../../src/commands/inventory/returns';
import { loadAccount360 } from '../../src/queries/crm/customers';
import { readDispatchSheet } from '../../src/queries/inventory/dispatch';
import { readBackorders, readInventoryReportWhole } from '../../src/queries/inventory/reports';
import { listItemBackorders, listReservations } from '../../src/queries/inventory/reservations';
import { listNotices } from '../../src/queries/notifications/notices';
import {
  getSalesOrder,
  listSalesOrders,
  searchSalesOrders,
} from '../../src/queries/sales/list-orders';
import {
  getOrderWithoutPrices,
  listOrdersWithoutPrices,
} from '../../src/queries/sales/orders-without-prices';
import { reservationFixture } from '../stock/reservation-fixture';
import {
  confirmedOrder,
  deliveredOrder,
  dispatchLinesOf,
  draftDispatch,
  freshItem,
  gain,
  run,
  type ReturnsWorld,
} from '../stock/returns-fixture';
import { stockFixture } from '../stock/stock-fixture';

// A dealer's own order has no lead, so it is read with the dealer. Whoever reads a dealer because
// they read every customer of the company opens the order's amounts only when they read leads too;
// the Inventory Manager reads every customer and no lead, so a dealer's order opens for them
// without prices, as every other order does. Nobody else reads less than before.

const E = 2;
const OTHER = 1;
const TOTAL = '8642.13';

let w: ReturnsWorld;
let tag: string;
let team: string;
/** One dealer's order in each company, of a relationship nobody of these tests owns. */
const order: Record<number, string> = {};
let dealer: string;
let item: string;

/** An order's number, in letters: a digit of its id could be one of the amount looked for. */
const orderNo = (id: string): string => `T${tag}/${inLetters(id.slice(-8))}`;

/** A dealer of the company and its confirmed order, with a proforma and a payment due. */
async function dealerOrder(
  entityId: number,
  by: { owner?: string; team?: string; lead?: string } = {},
): Promise<{ order: string; dealer: string }> {
  const [account, id, proforma] = [newId(), newId(), newId()];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'dealer', ${`Dealer ${tag} ${inLetters(account.slice(-6))}`}, ${w.lc.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${newId()}, ${account}, ${entityId}, ${by.owner ?? null}, ${by.team ?? null}, ${w.lc.id})`;
      if (by.lead !== undefined) {
        await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, created_by)
          select ${newId()}, ${entityId}, ${account}, st.pipeline_id, st.id, ${by.lead}, ${w.lc.id}
            from pipeline_stages st where st.kind = 'open' order by st.position, st.id limit 1`;
      }
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total, round_off,
                 grand_total, confirmed_at, confirmed_by, created_by)
        values (${id}, ${entityId}, ${orderNo(id)}, '2098-99', ${account}, 'dealer', ${w.f.tierId},
                '08', 'intra', 'confirmed', ${TOTAL}, 0, 0, 0, 0, 0, ${TOTAL}, now(), ${w.lc.id}, ${w.lc.id})`;
      await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku,
                 description, unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value, cgst,
                 sgst, igst, line_total)
        values (${newId()}, ${entityId}, ${id}, 1, ${item}, 'T', 'dealer line', 'nos', 1, ${TOTAL}, '8413',
                ${w.f.taxRate}, 12.00, ${TOTAL}, 0, 0, 0, ${TOTAL})`;
      await tx`insert into proformas (id, entity_id, proforma_no, fy, sales_order_id, place_of_supply_state,
                 supply_kind, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
        values (${proforma}, ${entityId}, ${`T${tag}/P/${inLetters(id.slice(-8))}`}, '2098-99', ${id}, '08', 'intra',
                ${TOTAL}, 0, 0, 0, 0, 0, ${TOTAL}, ${w.lc.id})`;
      await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                 paid_amount, due_rule, state, created_by)
        values (${newId()}, ${entityId}, ${id}, 1, 'full', 'Full', ${TOTAL}, 0, 'on_confirmation',
                'pending', ${w.lc.id})`;
    }),
  );
  return { order: id, dealer: account };
}

beforeAll(async () => {
  const exec = await createTestPrincipal('executive');
  const manager = await createTestPrincipal('inventory_manager', [E]);
  const lc = await createTestPrincipal('tele_caller_lc', [OTHER, E]);
  const s = await stockFixture(exec.id);
  const f = await reservationFixture(E, lc.id, '302061');
  tag = f.tag;
  w = {
    E,
    s,
    f,
    quarantine: newId(),
    surplus: newId(),
    manager,
    lc,
    exec,
    checker: manager,
    vendor: newId(),
  };
  await asMigrator(
    (m) => m`insert into bins (id, warehouse_id, code, kind, created_by) values
      (${w.quarantine}, ${s.hub}, 'Q1', 'quarantine', ${exec.id})`,
  );
  team = await createTestTeam(E);
  item = await freshItem(w);
  const here = await dealerOrder(E);
  order[E] = here.order;
  dealer = here.dealer;
  order[OTHER] = (await dealerOrder(OTHER)).order;
}, 120_000);

afterAll(closeDb);

const rowsOf = async <T>(
  who: Principal,
  statement: SQL,
  pool: (typeof SWEEP_POOLS)[number] = 'app_user',
) => [...((await asPrincipalOn(who, pool, ({ tx }) => tx.execute(statement))) as unknown as T[])];

/** Which of the orders given the caller selects, with a line of each, on both pools alike. */
async function selects(who: Principal, ids: readonly string[]): Promise<string[]> {
  const list = sql.raw(ids.map((id) => `'${id}'`).join(','));
  const answers = [];
  for (const pool of SWEEP_POOLS) {
    const orders = await rowsOf<{ id: string }>(
      who,
      sql`select id from sales_orders where id in (${list}) order by 1`,
      pool,
    );
    const lines = await rowsOf<{ id: string }>(
      who,
      sql`select sales_order_id as id from sales_order_lines where sales_order_id in (${list}) order by 1`,
      pool,
    );
    expect(lines).toEqual(orders);
    answers.push(orders.map((r) => r.id));
  }
  expect(answers[1]).toEqual(answers[0]);
  return answers[0] ?? [];
}

/** The seeded roles that read every customer of a company, and so every dealer. */
const READS_EVERY_CUSTOMER: readonly RoleKey[] = ROLE_KEYS.filter((role) =>
  principalFor(role).permissions.some(
    (g) => g.key === 'crm.account.read' && (g.scope === 'entity' || g.scope === 'all'),
  ),
);

describe('who reads a dealer’s order with its amounts', () => {
  it('names who reads every customer: all of them read leads but the Inventory Manager', () => {
    expect([...READS_EVERY_CUSTOMER].sort()).toEqual([
      'accounts',
      'agent:chief',
      'agent:sizing',
      'executive',
      'general_manager',
      'inventory_manager',
      'project_manager',
    ]);
    const noLeads = READS_EVERY_CUSTOMER.filter(
      (role) => !principalFor(role).permissions.some((g) => g.key === 'crm.lead.read'),
    );
    expect(noLeads).toEqual(['inventory_manager']);
  });

  it.each([...ROLE_KEYS])('%s, in its company, the other and both', async (role) => {
    const reads = READS_EVERY_CUSTOMER.includes(role) && role !== 'inventory_manager';
    const both = [order[OTHER] ?? '', order[E] ?? ''];
    expect(await selects(await createTestPrincipal(role, [E]), both)).toEqual(
      reads ? [order[E]] : [],
    );
    expect(await selects(await createTestPrincipal(role, [OTHER]), both)).toEqual(
      reads ? [order[OTHER]] : [],
    );
    expect(await selects(await createTestPrincipal(role, [OTHER, E]), both)).toEqual(
      reads ? [...both].sort() : [],
    );
  });

  it('a dealer of one’s own, of one’s team or with a lead of one’s own still opens its order', async () => {
    const cases: [RoleKey, { mine?: true; team?: true; lead?: true }, boolean][] = [
      ['tele_caller_lc', { mine: true }, true],
      ['tele_caller_lc', { lead: true }, true],
      ['tele_caller_cc', { lead: true }, true],
      ['store_manager', { mine: true }, true],
      ['field_engineer', { mine: true }, true],
      ['sales_team_lead', { team: true }, true],
      ['hr_admin', { mine: true }, false],
      // The Inventory Manager reads no order’s amounts, whoever the relationship names.
      ['inventory_manager', { mine: true }, false],
      ['inventory_manager', { team: true }, false],
      ['inventory_manager', { lead: true }, false],
    ];
    for (const [role, how, reads] of cases) {
      const who = await createTestPrincipal(role, [E], { teamId: team });
      const made = await dealerOrder(E, {
        ...(how.mine ? { owner: who.id } : {}),
        ...(how.team ? { team } : {}),
        ...(how.lead ? { lead: who.id } : {}),
      });
      expect({ role, how, seen: await selects(who, [made.order]) }).toEqual({
        role,
        how,
        seen: reads ? [made.order] : [],
      });
    }
  });

  it('goes by the permissions, whatever the role is called', async () => {
    const holding = (...permissions: PermissionGrant[]) =>
      createTestPrincipal('store_manager', [E], { permissions });
    const everyCustomer: PermissionGrant = { key: 'crm.account.read', scope: 'entity' };
    const dispatches: PermissionGrant = { key: 'inventory.dispatch.write', scope: 'entity' };
    const everyLead: PermissionGrant = { key: 'crm.lead.read', scope: 'entity' };
    const mine = [order[E] ?? ''];
    expect(await selects(await holding(everyCustomer), mine)).toEqual([]);
    expect(await selects(await holding(everyCustomer, dispatches), mine)).toEqual([]);
    expect(await selects(await holding(everyCustomer, everyLead), mine)).toEqual(mine);
    // A read of leads at any scope does: nobody who reads leads loses anything.
    for (const scope of ['team', 'own'] as const) {
      const some = await holding(everyCustomer, { key: 'crm.lead.read', scope });
      expect(await selects(some, mine), scope).toEqual(mine);
    }
    expect(await selects(await holding(everyCustomer, dispatches, everyLead), mine)).toEqual(mine);
    // An Executive’s grant to the Inventory Manager’s own role does the same.
    const customised = await createTestPrincipal('inventory_manager', [E], {
      permissions: [...w.manager.permissions, everyLead],
    });
    expect(await selects(customised, mine)).toEqual(mine);
  });

  it('an agent or a voice session with this role’s permissions reads none, and no order of any kind', async () => {
    const agent = await createTestPrincipal('agent:copilot', [E]);
    const voice = await createTestVoicePrincipal('inventory_manager', [E]);
    for (const by of [agent, voice]) {
      const who = { ...by, permissions: w.manager.permissions };
      expect(await selects(who, [order[E] ?? ''])).toEqual([]);
      await expect(
        asPrincipal(who, (ctx) =>
          getOrderWithoutPrices(ctx, { entityId: E, orderId: order[E] ?? '' }),
        ),
      ).rejects.toMatchObject({ code: 'forbidden' });
    }
  });
});

describe('a person with this role in one company and another in the other', () => {
  /** The person as their sign-in resolves them, viewing one company or all of theirs. */
  async function person(elsewhere: RoleKey) {
    const user = await createTestUser(
      [
        { entityId: OTHER, roleKey: elsewhere },
        { entityId: E, roleKey: 'inventory_manager' },
      ],
      { twoFactorEnabled: true },
    );
    const rows = await loadUserGrants(user.id);
    return (viewing?: number): Principal => {
      const outcome = resolvePrincipalFromGrants(user.id, rows, viewing);
      if (outcome.kind !== 'principal') throw new Error(outcome.kind);
      return outcome.principal;
    };
  }
  const both = () => [order[OTHER] ?? '', order[E] ?? ''].sort();

  it.each(['general_manager', 'accounts'] as const)(
    'keeps what %s gives in its own company, and opens none with its amounts in this one',
    async (role) => {
      const as = await person(role);
      expect(await selects(as(OTHER), both())).toEqual([order[OTHER]]);
      expect(await selects(as(E), both())).toEqual([]);
      // “All companies” gives what the two roles share, which holds no read of leads.
      expect(await selects(as(), both())).toEqual([]);
    },
  );
});

describe('what the Inventory Manager is answered for a dealer’s order', () => {
  const holdsMoney = (answer: unknown) =>
    [
      TOTAL,
      TOTAL.replace('.', ''),
      TOTAL.slice(0, -3),
      'grandTotal',
      'lineTotal',
      'unitPrice',
    ].filter((t) => withoutIds(answer).includes(t));

  it('the form without prices, in the page, the list and the dealer’s page; the full reads give none', async () => {
    const orderId = order[E] ?? '';
    const answers = await asPrincipal(w.manager, async (ctx) => ({
      page: await getOrderWithoutPrices(ctx, { entityId: E, orderId }),
      list: await listOrdersWithoutPrices(ctx, { q: `T${tag}`, limit: 100 }),
      customer: await loadAccount360(ctx, { entityId: E, accountId: dealer }),
      full: await listSalesOrders(ctx, { limit: 100 }),
      search: await searchSalesOrders(ctx, { q: `T${tag}`, limit: 20 }),
    }));
    expect(answers.page.id).toBe(orderId);
    expect(answers.list.items.map((o) => o.id)).toContain(orderId);
    expect(answers.customer.orders).toEqual([]);
    expect(answers.customer.ordersWithoutPrices?.map((o) => o.id)).toEqual([orderId]);
    expect(answers.full.items).toEqual([]);
    expect(answers.search).toEqual([]);
    expect(holdsMoney(answers)).toEqual([]);
    await expect(
      asPrincipal(w.manager, (ctx) => getSalesOrder(ctx, { entityId: E, orderId })),
    ).rejects.toMatchObject({ code: 'not_found' });
    // Where the amounts are read, the same walk finds them, and the dealer’s page is as it was.
    const executive = await asPrincipal(w.exec, (ctx) =>
      loadAccount360(ctx, { entityId: E, accountId: dealer }),
    );
    expect(executive.orders.map((o) => o.grandTotal)).toEqual([TOTAL]);
    expect(executive.ordersWithoutPrices).toBeNull();
    expect(holdsMoney(executive)).toContain('grandTotal');
  });

  it('the dealer’s page lists that dealer’s orders of that company only, and only to a dispatcher', async () => {
    const more = await asMigrator(
      (m) =>
        m<
          { n: number }[]
        >`select count(*)::int as n from sales_orders where account_id = ${dealer}`,
    );
    expect(more).toEqual([{ n: 1 }]);
    const ask = (who: Principal, e: number) =>
      rowsOf<{ id: string }>(
        who,
        sql`select s::text as id from app.account_orders_without_prices(${e}::smallint, ${dealer}::uuid, 20) s`,
      );
    expect(await ask(w.manager, E)).toEqual([{ id: order[E] }]);
    expect(await ask(w.manager, OTHER)).toEqual([]);
    expect(await ask(await createTestPrincipal('inventory_manager', [OTHER]), E)).toEqual([]);
    for (const role of ['accounts', 'store_manager', 'agent:chief'] as const) {
      await expect(ask(await createTestPrincipal(role, [E]), E)).rejects.toMatchObject({
        cause: { code: '42501' },
      });
    }
  });

  it('no row or definer gives an amount: lines, proformas, payments, quotes and what reads an order’s money', async () => {
    const id = order[E] ?? '';
    for (const pool of SWEEP_POOLS) {
      for (const table of [
        'sales_order_lines',
        'proformas',
        'payment_milestones',
        'payments',
        'payment_reminders',
        'reconciliation_links',
        'order_money_settlements',
        'order_money_back',
        'order_goods_credited',
        'order_credit_notes_due',
      ]) {
        expect({
          table,
          pool,
          rows: await rowsOf(
            w.manager,
            sql`select 1 from ${sql.identifier(table)} where sales_order_id = ${id}`,
            pool,
          ),
        }).toEqual({ table, pool, rows: [] });
      }
    }
    const definers: Record<string, SQL> = {
      search: sql`select app.order_search_ids(${`T${tag}`}, null, 200) as a`,
      milestones: sql`select app.order_milestone_facts(${id}::uuid) as a`,
      credit: sql`select confirmed_unpaid as a from app.dealer_credit_position(${E}::smallint, ${dealer}::uuid, null)`,
      creditForOrder: sql`select confirmed_unpaid as a from app.dealer_credit_position(${E}::smallint, ${dealer}::uuid, ${id}::uuid)`,
      commission: sql`select amount as a from app.order_commission_rule(${id}::uuid)`,
      recon: sql`select app.recon_order(${id}::uuid, false) as a`,
      reminders: sql`select amount_due as a from app.payment_reminders_due(${E}::smallint, current_date, '{0}'::smallint[], null, 10)`,
      proforma: sql`select app.proforma_for_print(p.id) as a from (select ${id}::uuid as id) p`,
      status: sql`select grand_total as a from app.status_summary(${id}::uuid)`,
      toFollow: sql`select app.orders_to_follow(${E}::smallint, null, 10) as a`,
      moneyBack: sql`select app.order_money_owed(${id}::uuid) as a`,
    };
    for (const [name, statement] of Object.entries(definers)) {
      const got = await rowsOf(w.manager, statement).then(
        (rows) => rows.filter((r) => (r as { a: unknown }).a !== null),
        (e: unknown) => (e as { cause?: { code?: string } }).cause?.code,
      );
      expect({ name, got }).toEqual({
        name,
        got: name === 'search' ? [] : '42501',
      });
    }
  });
});

describe('the Inventory Manager’s work on an order with no lead goes on', () => {
  it('holds, picks, readies and sends it, and takes a part of it back, naming the order throughout', async () => {
    const [pump, cable] = [await freshItem(w), await freshItem(w)];
    await gain(w, w.s.binA, pump, '3', '10');
    const { orderId } = await confirmedOrder(w, [
      { itemId: pump, qty: '2', total: '100.00' },
      { itemId: cable, qty: '1', total: '50.00' },
    ]);
    // The fixture's customer becomes the dealer the order was made for.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`update accounts set type = 'dealer' where id = ${w.f.account}`;
        await tx`update sales_orders set account_type = 'dealer' where id = ${orderId}`;
      }),
    );
    expect(await selects(w.manager, [orderId])).toEqual([]);
    const { soNo } = await asPrincipal(w.manager, (ctx) =>
      getOrderWithoutPrices(ctx, { entityId: E, orderId }),
    );

    const held = await asPrincipal(w.manager, (ctx) =>
      listReservations(ctx, { entityId: E, orderId }),
    );
    expect(new Set(held.items.map((h) => h.soNo))).toEqual(new Set([soNo]));
    await run(w.manager, extendReservation, {
      entityId: E,
      reservationId: held.items[0]?.id,
      authority: 'stock',
      reason: 'The truck comes next week',
    });
    const waiting = await asPrincipal(w.manager, (ctx) =>
      listItemBackorders(ctx, { entityId: E, itemId: cable }),
    );
    expect(waiting.items.map((b) => b.soNo)).toEqual([soNo]);
    // The report of orders waiting for stock, on the screen and in the download.
    // The screen's to its last page: the oldest come first, those of other files among them.
    const [screen, download] = await asPrincipal(w.manager, async (ctx) => {
      const rows: BackordersDto['rows'] = [];
      let cursor: string | undefined;
      do {
        const page: BackordersDto = await readBackorders(ctx, {
          entityId: E,
          limit: 100,
          ...(cursor === undefined ? {} : { cursor }),
        });
        rows.push(...page.rows);
        cursor = page.nextCursor ?? undefined;
      } while (cursor !== undefined);
      const whole = await readInventoryReportWhole(
        ctx,
        { report: 'backorders', entityId: E, filters: {} },
        new Date(),
      );
      if (whole.report !== 'backorders') throw new Error('another report');
      return [rows, whole.rows];
    });
    for (const rows of [screen, download]) {
      expect(rows.find((r) => r.itemId === cable)).toMatchObject({
        soNo,
        salesOrderId: orderId,
      });
    }

    const dispatchId = await draftDispatch(w, orderId);
    const [line] = await dispatchLinesOf(dispatchId);
    await run(w.manager, pickDispatch, { entityId: E, dispatchId, lineId: line?.id, qty: '2.000' });
    await run(w.manager, readyDispatch, { entityId: E, dispatchId });
    await run(w.manager, departDispatch, { entityId: E, dispatchId });
    const sheet = await asPrincipal(w.manager, (ctx) =>
      readDispatchSheet(ctx, { entityId: E, dispatchId }),
    );
    // The delivery's value stays on its sheet, since the e-way bill needs it; each line's does not.
    expect(sheet).toMatchObject({ state: 'in_transit', salesOrderId: orderId, soNo });
    expect(sheet.consignmentValue).toBe('100.00');
    expect(sheet.lines.map((l) => [l.qty, l.value])).toEqual([['2.000', null]]);
    const inFull = await asPrincipal(w.exec, (ctx) =>
      readDispatchSheet(ctx, { entityId: E, dispatchId }),
    );
    expect(inFull.lines.map((l) => l.value)).toEqual(['100.00']);
    expect({ ...inFull, lines: [] }).toEqual({ ...sheet, lines: [] });

    await asMigrator((m) => m`update accounts set type = 'farm' where id = ${w.f.account}`);
    const sent = await deliveredOrder(w, [{ itemId: pump, qty: '1', unitCost: '10' }]);
    expect(await selects(w.manager, [sent.orderId])).toEqual([]);
    const [back] = await dispatchLinesOf(sent.dispatchId);
    const made = await run<{ returnId: string }>(w.manager, createReturn, {
      entityId: E,
      kind: 'customer',
      dispatchId: sent.dispatchId,
      reason: 'Not needed at the site',
      lines: [{ sourceLineId: back?.id, qty: '1' }],
    });
    expect(made.returnId).toBeTruthy();
  });

  it('a notice about an order names it', async () => {
    const id = order[E] ?? '';
    await asMigrator(
      (m) => m`insert into notifications (id, entity_id, user_id, type, subject_type, subject_id,
                                          payload_json, dedupe_key)
        values (${newId()}, ${E}, ${w.manager.id}, 'reservation_expiring', 'sales_order', ${id},
                ${m.json({ accountId: dealer })}, ${`test:${id}`})`,
    );
    const { items } = await asPrincipal(w.manager, (ctx) => listNotices(ctx, { limit: 20 }));
    expect(items.map((n) => n.orderNo)).toEqual([orderNo(id)]);
  });
});
