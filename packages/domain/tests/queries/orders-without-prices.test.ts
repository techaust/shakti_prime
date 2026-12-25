import {
  AGENT_ROLE_KEYS,
  newId,
  ROLE_KEYS,
  STAFF_ROLE_KEYS,
  type Principal,
  type StaffRoleKey,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
  forbiddenFields,
  isPersonOwn,
  principalFor,
  sweepPrincipals,
  SWEEP_POOLS,
  tierId,
  inLetters,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCustomerLoan } from '../../src/commands/crm/loans-create';
import { rejectCustomerLoan } from '../../src/commands/crm/loans-reject';
import { createReturn } from '../../src/commands/inventory/returns';
import { readLineAvailability } from '../../src/queries/inventory/availability';
import { listOrderDispatches } from '../../src/queries/inventory/dispatch';
import { listItemBackorders, listReservations } from '../../src/queries/inventory/reservations';
import { listReturnWork } from '../../src/queries/inventory/return-work';
import { readReturnSheet } from '../../src/queries/inventory/returns';
import { getSalesOrder, listSalesOrders } from '../../src/queries/sales/list-orders';
import {
  getOrderWithoutPrices,
  listOrdersWithoutPrices,
  searchOrdersWithoutPrices,
  seesOrdersWithoutPrices,
} from '../../src/queries/sales/orders-without-prices';
import { reservationFixture } from '../stock/reservation-fixture';
import {
  completeDispatch,
  confirmedOrder,
  dispatchLinesOf,
  draftDispatch,
  freshItem,
  gain,
  run,
  type ReturnsWorld,
} from '../stock/returns-fixture';
import { stockFixture } from '../stock/stock-fixture';

// A dispatcher opens every order of their companies, and no answer holds a price. The orders are
// made from quotes, so row security reads them with their lead, which the Inventory Manager does
// not read; one more is a dealer's own. Company E's main order goes through stock, dispatch and a
// return, so the whole of what the page reads is walked for money: by the figures its records
// hold, by the shape of a sum of money, and by the names of the fields.

const E = 2;
const OTHER = 1;
/** Who holds `inventory.dispatch.write`, and so gets this read (docs/07-security.md §3.2). */
const DISPATCHERS: readonly StaffRoleKey[] = [
  'executive',
  'general_manager',
  'inventory_manager',
  'project_manager',
];

/** Figures no other record of the file holds: the order's lines, its quote, a payment and a loan. */
const LINE_TOTALS = ['4321.77', '2345.91'] as const;
const GRAND = '6667.68';
const QUOTE_TOTAL = '6789.43';
const DUE = '1357.24';
const LOAN = '154321.00';
const FIGURES = [...LINE_TOTALS, GRAND, QUOTE_TOTAL, DUE, LOAN];
/** The same figures without their paise or their point, however an answer might write them. */
const FIGURE_TEXTS = FIGURES.flatMap((f) => [f, f.replace('.', ''), f.slice(0, -3)]);

let w: ReturnsWorld;
let tag: string;
let owner: Principal;
let priceList: string;
const ids: Record<
  'main' | 'draft' | 'held' | 'cancelled' | 'dealer' | 'elsewhere' | 'quote' | 'lead' | 'loan',
  string
> = {
  main: '',
  draft: '',
  held: '',
  cancelled: '',
  dealer: '',
  elsewhere: '',
  quote: '',
  lead: '',
  loan: '',
};
let dispatchId: string;
/** The main order's item still to come. */
let shortItem: string;
let returnId: string;

const on = (who: Principal, pool: (typeof SWEEP_POOLS)[number], statement: SQL) =>
  asPrincipalOn(who, pool, ({ tx }) => tx.execute(statement)) as unknown as Promise<
    { n: number }[]
  >;

/** A lead of the shared customer in a company and an accepted quote of it, owned by `owner`. */
async function leadAndQuote(entityId: number): Promise<{ lead: string; quote: string }> {
  const [lead, quote] = [newId(), newId()];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id,
                 owner_id, created_by)
        select ${lead}, ${entityId}, ${w.f.account}, ${w.f.site}, st.pipeline_id, st.id, ${owner.id}, ${owner.id}
          from pipeline_stages st where st.kind = 'open' order by st.position, st.id limit 1`;
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, site_id,
                 tier_id, price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, state,
                 accepted_via, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
        values (${quote}, ${entityId}, ${`R${tag}/Q/${inLetters(quote.slice(-6))}`}, '2098-99', ${lead}, ${w.f.account},
                ${w.f.site}, ${w.f.tierId}, ${priceList}, 'none', '08', 'intra', now() + interval '15 days',
                'accepted', 'whatsapp_reply', ${QUOTE_TOTAL}, 0, 0, 0, 0, 0, ${QUOTE_TOTAL}, ${owner.id})`;
    }),
  );
  return { lead, quote };
}

/** An order written as it stands, made from a quote unless `accountId` names a dealer. */
async function order(row: {
  entityId: number;
  no: string;
  state?: 'draft' | 'cancelled';
  held?: boolean;
  dealer?: string;
}): Promise<string> {
  const id = newId();
  const source = row.dealer === undefined ? await leadAndQuote(row.entityId) : undefined;
  await asMigrator(
    (
      m,
    ) => m`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id,
               account_type, site_id, tier_id, place_of_supply_state, supply_kind, state, cancel_reason,
               credit_held_at, credit_hold_reason, credit_hold_json, subtotal, cgst, sgst, igst,
               tax_total, round_off, grand_total, created_by)
      values (${id}, ${row.entityId}, ${`R${tag}/${row.no}`}, '2098-99', ${source?.quote ?? null},
              ${source?.lead ?? null}, ${row.dealer ?? w.f.account},
              ${row.dealer === undefined ? 'farm' : 'dealer'}, ${row.dealer === undefined ? w.f.site : null},
              ${w.f.tierId}, '08', 'intra', ${row.state ?? 'draft'},
              ${row.state === 'cancelled' ? 'Customer changed their mind' : null},
              ${row.held === true ? new Date() : null}, ${row.held === true ? 'credit_limit_missing' : null},
              ${row.held === true ? m.json({ exposure: GRAND }) : null},
              ${GRAND}, 0, 0, 0, 0, 0, ${GRAND}, ${owner.id})`,
  );
  return id;
}

beforeAll(async () => {
  const exec = await createTestPrincipal('executive');
  const manager = await createTestPrincipal('inventory_manager', [E]);
  owner = await createTestPrincipal('tele_caller_lc', [OTHER, E]);
  const s = await stockFixture(exec.id);
  const f = await reservationFixture(E, owner.id, '302061');
  tag = f.tag;
  w = {
    E,
    s,
    f,
    quarantine: newId(),
    surplus: newId(),
    manager,
    lc: owner,
    exec,
    checker: manager,
    vendor: newId(),
  };
  const dealer = newId();
  priceList = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into bins (id, warehouse_id, code, kind, created_by) values
        (${w.quarantine}, ${s.hub}, 'Q1', 'quarantine', ${exec.id})`;
      await tx`update customer_sites set address = 'Plot 7, canal road', village = 'Rampura', tehsil = 'Chomu',
                 district = 'Jaipur' where id = ${f.site}`;
      // The customer belongs to both companies.
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${f.account}, ${OTHER}, ${owner.id}, ${owner.id})`;
      await tx`insert into accounts (id, type, name, created_by)
        values (${dealer}, 'dealer', ${`Dealer ${tag}`}, ${owner.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${dealer}, ${E}, ${owner.id}, ${owner.id})`;
      await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
        values (${priceList}, ${tierId('dealer')}, ${E}, ${9300 + Math.floor(Math.random() * 90_000)},
                '2090-01-01', now())`;
    }),
  );

  // The main order: 4 of one item, 2 of them in the hub, 1 in the other hub and 1 still to come; 1
  // of another. What the hub holds is sent and one unit comes back.
  const pump = await freshItem(w);
  const cable = await freshItem(w);
  shortItem = pump;
  await gain(w, s.binA, pump, '2', '10');
  await gain(w, s.otherBin, pump, '1', '10');
  await gain(w, s.binA, cable, '1', '10');
  const made = await confirmedOrder(w, [
    { itemId: pump, qty: '4', total: LINE_TOTALS[0] },
    { itemId: cable, qty: '1', total: LINE_TOTALS[1] },
  ]);
  ids.main = made.orderId;
  const source = await leadAndQuote(E);
  ids.lead = source.lead;
  ids.quote = source.quote;
  await asMigrator(
    (m) => m`update sales_orders set quote_id = ${source.quote}, opportunity_id = ${source.lead}
              where id = ${ids.main}`,
  );
  dispatchId = await draftDispatch(w, ids.main);
  await completeDispatch(w, dispatchId);
  const [sent] = await dispatchLinesOf(dispatchId);
  returnId = (
    await run<{ returnId: string }>(manager, createReturn, {
      entityId: E,
      kind: 'customer',
      dispatchId,
      reason: 'One unit more than the site needs',
      lines: [{ sourceLineId: sent?.id, qty: '1' }],
    })
  ).returnId;

  ids.draft = await order({ entityId: E, no: 'D1' });
  ids.held = await order({ entityId: E, no: 'D1/held', held: true });
  ids.cancelled = await order({ entityId: E, no: 'C1', state: 'cancelled' });
  ids.dealer = await order({ entityId: E, no: 'T1', dealer });
  ids.elsewhere = await order({ entityId: OTHER, no: 'D1/other' });
}, 120_000);

afterAll(closeDb);

const ordersOfE = () => [ids.main, ids.draft, ids.held, ids.cancelled, ids.dealer].sort();

/** Every order of this file the caller lists, page by page, two at a time. */
async function listed(who: Principal, filter: Record<string, unknown> = {}): Promise<string[]> {
  const seen: string[] = [];
  let cursor: string | null = null;
  do {
    const page = await asPrincipal(who, (ctx) =>
      listOrdersWithoutPrices(ctx, {
        q: `R${tag}`,
        limit: 2,
        ...filter,
        ...(cursor === null ? {} : { cursor }),
      }),
    );
    seen.push(...page.items.map((i) => i.id));
    cursor = page.nextCursor;
  } while (cursor !== null);
  return seen;
}

const read = (who: Principal, orderId: string, entityId = E) =>
  asPrincipal(who, (ctx) => getOrderWithoutPrices(ctx, { entityId, orderId }));
const search = async (who: Principal, q: string) =>
  (await asPrincipal(who, (ctx) => searchOrdersWithoutPrices(ctx, { q, limit: 20 }))).map(
    (h) => h.id,
  );

/** The code each of the three reads refuses the caller with, or `answered`. */
async function outcomes(who: Principal, orderId: string, entityId: number): Promise<string[]> {
  const calls: ((ctx: RequestContext) => Promise<unknown>)[] = [
    (ctx) => listOrdersWithoutPrices(ctx, { q: `R${tag}` }),
    (ctx) => searchOrdersWithoutPrices(ctx, { q: `R${tag}` }),
    (ctx) => getOrderWithoutPrices(ctx, { entityId, orderId }),
  ];
  return Promise.all(
    calls.map((call) =>
      asPrincipal(who, call).then(
        () => 'answered',
        (e: unknown) => (e as { code?: string }).code ?? String(e),
      ),
    ),
  );
}

describe('who is shown the orders without their prices', () => {
  it('only a person who sends goods and does not read every order in full', () => {
    const shown = (role: Parameters<typeof principalFor>[0]) =>
      seesOrdersWithoutPrices(principalFor(role, [E]));
    expect(ROLE_KEYS.filter(shown)).toEqual(['inventory_manager']);
    const manager = principalFor('inventory_manager', [E]);
    expect(seesOrdersWithoutPrices({ ...manager, kind: 'voice_session' })).toBe(false);
  });
});

describe('who reads the orders without their prices, and which', () => {
  it.each([...STAFF_ROLE_KEYS])('%s, in one company, the other and both', async (role) => {
    const here = await createTestPrincipal(role, [E]);
    const there = await createTestPrincipal(role, [OTHER]);
    const both = await createTestPrincipal(role, [OTHER, E]);
    if (!DISPATCHERS.includes(role)) {
      for (const who of [here, there, both]) {
        expect(await outcomes(who, ids.main, E)).toEqual(['forbidden', 'forbidden', 'forbidden']);
      }
      return;
    }
    expect((await listed(here)).sort()).toEqual(ordersOfE());
    expect(await listed(there)).toEqual([ids.elsewhere]);
    expect((await listed(both)).sort()).toEqual([...ordersOfE(), ids.elsewhere].sort());
    expect((await search(here, `R${tag}`)).sort()).toEqual(ordersOfE());
    expect(await search(there, `R${tag}`)).toEqual([ids.elsewhere]);
    for (const id of ordersOfE()) expect((await read(here, id)).id).toBe(id);
    // The customer is both companies': the other company's order of theirs is still not here.
    await expect(read(here, ids.elsewhere)).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'order_missing' },
    });
    await expect(read(here, ids.elsewhere, OTHER)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(read(both, ids.elsewhere, E)).rejects.toMatchObject({ code: 'not_found' });
    expect((await read(both, ids.elsewhere, OTHER)).entityId).toBe(OTHER);
    // A request of both companies narrowed to one lists that one.
    expect(await listed(both, { entityId: OTHER })).toEqual([ids.elsewhere]);
    await expect(listed(here, { entityId: OTHER })).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('each definer keeps the companies apart itself, called without the query around it', async () => {
    const there = await createTestPrincipal('inventory_manager', [OTHER]);
    const calls = {
      orders: sql`select order_id::text as id from app.orders_without_prices(array[${ids.main}, ${ids.elsewhere}]::uuid[])`,
      lines: sql`select line_id::text as id from app.order_lines_without_prices(${ids.main}::uuid)`,
      page: sql`select order_id::text as id from app.order_page_without_prices(null, null, false, ${`R${tag}`}, null, null, 100)`,
      ofCompany: sql`select order_id::text as id from app.order_page_without_prices(${E}::smallint, null, false, ${`R${tag}`}, null, null, 100)`,
      search: sql`select s::text as id from app.order_search_without_prices(${`R${tag}`}, 20) s`,
    };
    const expected: Record<string, string[]> = {
      orders: [ids.elsewhere],
      lines: [],
      page: [ids.elsewhere],
      ofCompany: [],
      search: [ids.elsewhere],
    };
    for (const pool of SWEEP_POOLS) {
      for (const [name, statement] of Object.entries(calls)) {
        const rows = (await asPrincipalOn(there, pool, ({ tx }) =>
          tx.execute(statement),
        )) as unknown as { id: string }[];
        expect({ pool, name, got: rows.map((r) => r.id) }).toEqual({
          pool,
          name,
          got: expected[name],
        });
      }
    }
    // The order has lines to be kept: its own company's dispatcher reads them.
    expect([
      ...((await asPrincipal(w.manager, ({ tx }) =>
        tx.execute(calls.lines),
      )) as unknown as unknown[]),
    ]).toHaveLength(2);
  });

  it('gives the other dispatchers no order they did not read already', async () => {
    for (const role of DISPATCHERS) {
      const who = await createTestPrincipal(role, [E]);
      const full = await asPrincipal(who, (ctx) =>
        listSalesOrders(ctx, { q: `R${tag}`, limit: 100 }),
      );
      const readable = full.items.map((i) => i.id).sort();
      // The Inventory Manager alone gains: in full, they read none, a dealer's own order included.
      expect(readable, role).toEqual(role === 'inventory_manager' ? [] : ordersOfE());
    }
  });

  it('answers a request of no company with no order', async () => {
    const nowhere = await createTestPrincipal('inventory_manager', []);
    expect(nowhere.entityIds).toEqual([]);
    expect(await listed(nowhere)).toEqual([]);
    expect(await search(nowhere, `R${tag}`)).toEqual([]);
    await expect(read(nowhere, ids.main)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('never an agent, the platform or a voice session', async () => {
    const others = sweepPrincipals(E, ['executive', 'inventory_manager']).filter(
      (p) => !isPersonOwn(p.principal),
    );
    expect(others.length).toBeGreaterThan(AGENT_ROLE_KEYS.length);
    for (const { label, principal } of others) {
      expect({ label, got: await outcomes(principal, ids.main, E) }).toEqual({
        label,
        got: ['forbidden', 'forbidden', 'forbidden'],
      });
    }
  });

  it('whoever holds the lead: an order whose lead moved or was archived stays the dispatcher’s', async () => {
    const next = await createTestPrincipal('tele_caller_lc', [E]);
    const fullRead = (who: Principal) =>
      asPrincipal(who, (ctx) => getSalesOrder(ctx, { entityId: E, orderId: ids.main }));
    expect((await fullRead(owner)).id).toBe(ids.main);
    const before = await read(w.manager, ids.main);
    await asMigrator(
      (m) => m`update opportunities set owner_id = ${next.id} where id = ${ids.lead}`,
    );
    try {
      // The full read went with the lead; this one did not change, and is neither owner's.
      await expect(fullRead(owner)).rejects.toMatchObject({ code: 'not_found' });
      expect((await fullRead(next)).id).toBe(ids.main);
      expect(await read(w.manager, ids.main)).toEqual(before);
      expect(await outcomes(owner, ids.main, E)).not.toContain('answered');
      expect(await outcomes(next, ids.main, E)).not.toContain('answered');
      await asMigrator(
        (m) => m`update opportunities set archived_at = now() where id = ${ids.lead}`,
      );
      expect(await read(w.manager, ids.main)).toEqual(before);
      expect(await listed(w.manager)).toContain(ids.main);
    } finally {
      await asMigrator(
        (m) => m`update opportunities set owner_id = ${owner.id}, archived_at = null
                  where id = ${ids.lead}`,
      );
    }
  });
});

describe('nothing else opens with it', () => {
  it('the Inventory Manager selects no order, line, quote, lead or payment, on either pool', async () => {
    await asMigrator(
      (
        m,
      ) => m`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                                               paid_amount, due_rule, state, created_by)
        values (${newId()}, ${E}, ${ids.main}, 3, 'installation', 'Installation', ${DUE}, 0,
                'on_installation', 'pending', ${owner.id})`,
    );
    const counts: Record<string, SQL> = {
      sales_orders: sql`select count(*)::int as n from sales_orders where so_no like ${`R${tag}/%`}`,
      sales_order_lines: sql`select count(*)::int as n from sales_order_lines where sales_order_id = ${ids.main}`,
      quotes: sql`select count(*)::int as n from quotes where quote_no like ${`R${tag}/%`}`,
      quote_lines: sql`select count(*)::int as n from quote_lines where quote_id = ${ids.quote}`,
      opportunities: sql`select count(*)::int as n from opportunities where account_id = ${w.f.account}`,
      payment_milestones: sql`select count(*)::int as n from payment_milestones where sales_order_id = ${ids.main}`,
      proformas: sql`select count(*)::int as n from proformas where sales_order_id = ${ids.main}`,
      payments: sql`select count(*)::int as n from payments where entity_id = ${E}`,
      // The dealer's own order, whose dealer they read.
      dealer: sql`select count(*)::int as n from sales_orders where id = ${ids.dealer}`,
    };
    const both = await createTestPrincipal('inventory_manager', [OTHER, E]);
    for (const who of [w.manager, both]) {
      for (const pool of SWEEP_POOLS) {
        for (const [table, statement] of Object.entries(counts)) {
          expect({ table, pool, rows: await on(who, pool, statement) }).toEqual({
            table,
            pool,
            rows: [{ n: 0 }],
          });
        }
      }
    }
    // The figures are there to be read: the Executive counts them.
    expect(await on(w.exec, 'app_user', counts.payment_milestones ?? sql``)).toEqual([{ n: 2 }]);
    await expect(
      asPrincipal(w.manager, (ctx) => getSalesOrder(ctx, { entityId: E, orderId: ids.main })),
    ).rejects.toMatchObject({ code: 'not_found' });
  });
});

/** Field names that would carry money, or lead away from the order to its lead, quote or customer. */
const FORBIDDEN_KEYS =
  /price|rate|amount|total|tax|gst|value|margin|cost|paid|balance|limit|exposure|outstanding|opportunity|lead|quote|account|phone|tier/i;
/** A sum of money as every DTO writes one: two decimals. A quantity has three. */
const MONEY = /(^|[^\d.])\d+\.\d{2}(?!\d)|₹|\bRs\b/;

/** Every field and text of an answer that could be money, or a way to it, by its path. */
function moneyIn(answer: unknown, keys = FORBIDDEN_KEYS): string[] {
  const found = forbiddenFields(answer, { texts: FIGURE_TEXTS });
  const walk = (v: unknown, path: string): void => {
    if (typeof v === 'string' && MONEY.test(v)) found.push(`${path} = ${v}`);
    if (v === null || typeof v !== 'object') return;
    for (const [k, x] of Object.entries(v)) {
      if (!Array.isArray(v) && keys.test(k)) found.push(`${path}.${k}`);
      walk(x, `${path}.${k}`);
    }
  };
  walk(answer, '');
  return found;
}

describe('what the answers hold', () => {
  it('the order: its number, state, customer, site, items and quantities, and nothing more', async () => {
    const answer = await read(w.manager, ids.main);
    expect(answer).toEqual({
      id: ids.main,
      entityId: E,
      soNo: expect.stringMatching(new RegExp(`^R${tag}/`)) as string,
      customerName: `Reservation farm ${tag}`,

      addressLines: ['Plot 7, canal road', 'Rampura, Chomu', 'Jaipur 302061'],
      state: 'partially_dispatched',
      creditHeld: false,
      createdAt: expect.any(String) as string,
      waits: ['stock'],
      lines: [
        expect.objectContaining({ position: 1, qty: '4.000', unit: 'nos' }) as object,
        expect.objectContaining({ position: 2, qty: '1.000', unit: 'nos' }) as object,
      ],
    });
    expect(Object.keys(answer.lines[0] ?? {}).sort()).toEqual(
      ['description', 'id', 'itemId', 'kitId', 'position', 'qty', 'sku', 'unit'].sort(),
    );
  });

  it('no money, in any answer of it, the list, the search, an error or what the page reads beside it', async () => {
    const answers = await asPrincipal(w.manager, async (ctx) => ({
      orders: await Promise.all(
        ordersOfE().map((orderId) => getOrderWithoutPrices(ctx, { entityId: E, orderId })),
      ),
      list: await listOrdersWithoutPrices(ctx, { q: `R${tag}` }),
      search: await searchOrdersWithoutPrices(ctx, { q: `R${tag}` }),
      availability: await readLineAvailability(ctx, { entityId: E, kind: 'order', id: ids.main }),
      holds: await listReservations(ctx, { entityId: E, orderId: ids.main }),
      dispatches: await listOrderDispatches(ctx, { entityId: E, salesOrderId: ids.main }),
      returns: await listReturnWork(ctx, { entityId: E, view: 'to_do', limit: 100 }),
    }));
    // The holds, the dispatch and the return of an order the role could not open are all here.
    expect(answers.holds.items.map((h) => h.qty)).toEqual(['1.000']);
    expect(answers.dispatches.dispatches.map((d) => d.id)).toEqual([dispatchId]);
    expect(answers.returns.items.map((r) => r.id)).toContain(returnId);
    expect(answers.orders).toHaveLength(5);
    expect(moneyIn(answers)).toEqual([]);
    // The return's sheet has a field for a supplier return's value, empty for a customer's.
    const sheet = await asPrincipal(w.manager, (ctx) =>
      readReturnSheet(ctx, { entityId: E, returnId }),
    );
    expect(sheet).toMatchObject({ salesOrderId: ids.main, value: null });
    expect(forbiddenFields(sheet, { texts: FIGURE_TEXTS })).toEqual([]);

    const refusals = await Promise.all(
      [read(w.manager, ids.elsewhere), read(owner, ids.main), read(w.manager, 'not an id')].map(
        (call) =>
          call.then(
            () => 'answered',
            (e: unknown) => ({
              message: (e as Error).message,
              details: (e as { details?: unknown }).details,
            }),
          ),
      ),
    );
    expect(refusals).not.toContain('answered');
    expect(moneyIn(refusals)).toEqual([]);
  });

  it('the holds and the backorders name the order and its line to whoever sends it, and to nobody new', async () => {
    const names = (who: Principal) =>
      asPrincipal(who, async (ctx) => ({
        holds: (await listReservations(ctx, { entityId: E, itemId: shortItem })).items.map((h) => [
          h.soNo,
          h.linePosition,
        ]),
        waiting: (await listItemBackorders(ctx, { entityId: E, itemId: shortItem })).items.map(
          (b) => [b.soNo, b.linePosition],
        ),
      }));
    const { soNo } = await read(w.manager, ids.main);
    const named = { holds: [[soNo, 1]], waiting: [[soNo, 1]] };
    expect(await names(w.manager)).toEqual(named);
    expect(await names(w.exec)).toEqual(named);
    // The Store Manager reads stock and sends nothing: the order stays hidden, as before.
    expect(await names(await createTestPrincipal('store_manager', [E]))).toEqual({
      holds: [[null, null]],
      waiting: [[null, null]],
    });
  });

  it('the walk finds money where the full read holds it, so it can see it', async () => {
    const full = await asPrincipal(w.exec, (ctx) =>
      getSalesOrder(ctx, { entityId: E, orderId: ids.main }),
    );
    const found = moneyIn(full).join(' ');
    for (const field of ['totals', 'lineTotal', 'grandTotal', 'taxableValue', 'quoteId']) {
      expect(found).toContain(field);
    }
  });

  it('the same on the reader pool', async () => {
    const reads = (ctx: RequestContext) =>
      Promise.all([
        getOrderWithoutPrices(ctx, { entityId: E, orderId: ids.main }),
        listOrdersWithoutPrices(ctx, { q: `R${tag}` }),
        searchOrdersWithoutPrices(ctx, { q: `R${tag}` }),
      ]);
    expect(await asPrincipalOn(w.manager, 'app_reader', reads)).toEqual(
      await asPrincipalOn(w.manager, 'app_user', reads),
    );
  });
});

describe('the reasons an order waits, in words and never an amount', () => {
  const waits = async (orderId: string) => (await read(w.manager, orderId)).waits;
  const milestone = (state: 'pending' | 'paid') =>
    asMigrator(
      (
        m,
      ) => m`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                                               paid_amount, due_rule, state, created_by)
        values (${newId()}, ${E}, ${ids.main}, 2, 'balance', 'Balance', ${DUE},
                ${state === 'paid' ? DUE : 0}, 'before_dispatch', ${state}, ${owner.id})
        on conflict (sales_order_id, seq) do update
          set state = excluded.state, paid_amount = excluded.paid_amount`,
    );

  it('a draft for its confirmation, or for the customer’s credit; nothing once cancelled', async () => {
    expect(await waits(ids.draft)).toEqual(['confirmation']);
    expect(await waits(ids.held)).toEqual(['credit']);
    expect((await read(w.manager, ids.held)).creditHeld).toBe(true);
    expect(await waits(ids.cancelled)).toEqual([]);
  });

  it('an order with goods to send: the payment, the loan and the stock, each while it holds', async () => {
    expect(await waits(ids.main)).toEqual(['stock']);
    await milestone('pending');
    expect(await waits(ids.main)).toEqual(['payment', 'stock']);
    await milestone('paid');

    const lenderId = newId();
    await asMigrator(
      (m) => m`insert into lenders (id, entity_id, name, created_by)
        values (${lenderId}, ${E}, ${`Orders suite bank ${tag}`}, ${w.exec.id})`,
    );
    ids.loan = (
      await run<{ id: string }>(w.exec, createCustomerLoan, {
        entityId: E,
        orderId: ids.main,
        lenderId,
        amount: LOAN,
      })
    ).id;
    const waiting = await read(w.manager, ids.main);
    expect(waiting.waits).toEqual(['loan', 'stock']);
    expect(moneyIn(waiting)).toEqual([]);
    expect(JSON.stringify(waiting)).not.toContain('suite bank');
    await run(w.exec, rejectCustomerLoan, {
      entityId: E,
      loanId: ids.loan,
      reason: 'Papers incomplete',
      seen: { state: 'applied' },
    });
    expect(await waits(ids.main)).toEqual(['loan_rejected', 'stock']);

    // Wholly sent, it has nothing left to wait for, whatever its loan.
    await asMigrator((m) => m`update sales_orders set state = 'dispatched' where id = ${ids.main}`);
    expect(await waits(ids.main)).toEqual([]);
    await asMigrator(
      (m) => m`update sales_orders set state = 'partially_dispatched' where id = ${ids.main}`,
    );
  });
});

describe('the list and the search', () => {
  /** The order of `(created_at, id)`, newest first, as the table owner reads it. */
  const newest = async (where: 'both' | 'E') => {
    const rows = await asMigrator(
      (m) => m<{ id: string }[]>`select id from sales_orders
        where so_no like ${`R${tag}/%`} and entity_id = any (${where === 'E' ? [E] : [OTHER, E]})
        order by created_at desc, id desc`,
    );
    return rows.map((r) => r.id);
  };

  it('pages newest first over one company and several, with no row twice or missed', async () => {
    const both = await createTestPrincipal('inventory_manager', [OTHER, E]);
    expect(await listed(w.manager)).toEqual(await newest('E'));
    expect(await listed(both, { limit: 1 })).toEqual(await newest('both'));
    expect(await listed(both, { limit: 100 })).toEqual(await newest('both'));
    // Two orders of one moment take their place by id.
    await asMigrator(
      (m) => m`update sales_orders set created_at = '2026-11-02T06:00:00.123456Z'
                where id in (${ids.draft}, ${ids.elsewhere}, ${ids.cancelled})`,
    );
    expect(await listed(both, { limit: 1 })).toEqual(await newest('both'));
    await expect(listed(both, { cursor: 'bm90IGEgY3Vyc29y' })).rejects.toMatchObject({
      code: 'validation_failed',
    });
  });

  it('is the companies’ newest orders when nothing is asked for', async () => {
    const page = await asPrincipal(w.manager, (ctx) => listOrdersWithoutPrices(ctx, { limit: 50 }));
    const rows = await asMigrator(
      (m) => m<{ id: string }[]>`select id from sales_orders where entity_id = ${E}
        order by created_at desc, id desc limit 50`,
    );
    expect(page.items.map((i) => i.id)).toEqual(rows.map((r) => r.id));
  });

  it('filters by state, by the credit hold and by a part of the number, taken as typed', async () => {
    expect(await listed(w.manager, { state: 'cancelled' })).toEqual([ids.cancelled]);
    expect(await listed(w.manager, { heldForCredit: true })).toEqual([ids.held]);
    expect(await listed(w.manager, { heldForCredit: true, state: 'cancelled' })).toEqual([
      ids.held,
    ]);
    expect((await listed(w.manager, { state: 'draft' })).sort()).toEqual(
      [ids.draft, ids.held, ids.dealer].sort(),
    );
    expect((await listed(w.manager, { q: `r${tag.toLowerCase()}/d1` })).sort()).toEqual(
      [ids.draft, ids.held].sort(),
    );
    expect(await listed(w.manager, { q: `R${tag}%` })).toEqual([]);
    expect(await search(w.manager, `R${tag}_D1`)).toEqual([]);
  });

  it('the search puts the number typed whole first, however old', async () => {
    await asMigrator(
      (m) =>
        m`update sales_orders set created_at = now() - interval '2 years' where id = ${ids.draft}`,
    );
    expect(await search(w.manager, `R${tag}/D1`)).toEqual([ids.draft, ids.held]);
    const [first] = await asPrincipal(w.manager, (ctx) =>
      searchOrdersWithoutPrices(ctx, { q: `R${tag}/D1`, limit: 1 }),
    );
    expect(first).toEqual({
      id: ids.draft,
      entityId: E,
      soNo: `R${tag}/D1`,
      customerName: `Reservation farm ${tag}`,
      state: 'draft',
    });
  });
});
