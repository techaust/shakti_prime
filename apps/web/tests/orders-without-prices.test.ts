import { newId, type Principal } from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  forbiddenFields,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// The Orders screens, the search and their server actions for whoever sends the goods and reads no
// lead: what a page hands to the browser is walked for money, as its actions' answers are. The
// signed-in caller is a stand-in; the pages, the actions and the database are real. The rendered
// page's own source is read by the journey (`e2e/orders-without-prices.spec.ts`).

const request = vi.hoisted((): { principal: Principal | undefined } => ({ principal: undefined }));

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
  notFound: () => {
    throw new Error('not found');
  },
  useRouter: () => ({}),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: () => Promise.resolve((key: string) => key),
}));
vi.mock('../src/auth/current-principal', () => ({
  ACTIVE_ENTITY_COOKIE: 'entity',
  currentPrincipal: () => Promise.resolve(request.principal),
  currentPrincipalQuietly: () => Promise.resolve(request.principal),
  currentSession: () =>
    Promise.resolve({
      principal: request.principal,
      access: { entities: [{ entityId: E, entityName: 'Shakti Motor Pumps' }] },
    }),
}));

const E = 2;
const tag = testTag(8).toUpperCase();
/** Figures no other record holds: the order's line and total, its quote's and a payment. */
const FIGURES = ['7431.29', '7432.31', '7433.37', '2719.53'] as const;
const [LINE, GRAND, QUOTE, DUE] = FIGURES;
const TEXTS = FIGURES.flatMap((f) => [f, f.replace('.', ''), f.slice(0, -3)]);
const ids = {
  account: newId(),
  lead: newId(),
  quote: newId(),
  order: newId(),
  item: newId(),
  elsewhere: newId(),
};
const soNo = `W${tag}/SO/1`;
let im: Principal;
let gm: Principal;

const { getOrder, getOrderWithoutPrices, listOrders, listOrdersWithoutPrices } =
  await import('../src/actions/orders');
const { searchPalette } = await import('../src/actions/search');
const { default: OrdersPage } = await import('../src/app/(bos)/orders/page');
const { default: OrderPage } = await import('../src/app/(bos)/orders/[entityId]/[orderId]/page');

beforeAll(async () => {
  im = await createTestPrincipal('inventory_manager', [E]);
  gm = await createTestPrincipal('general_manager', [E]);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const rate = newId();
      const list = newId();
      const [tier] = await tx<{ id: string }[]>`select id from price_tiers order by code limit 1`;
      if (!tier) throw new Error('no price tier');
      await tx`insert into items (id, sku, name, category, hsn, unit)
        values (${ids.item}, ${`WOP-${tag}`}, ${`Orders pump ${tag}`}, 'pump', '8413', 'nos')`;
      await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref)
        values (${rate}, ${ids.item}, 12.00, '2026-04-01', 'orders without prices')`;
      await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
        values (${list}, ${tier.id}, ${E}, ${9300 + Math.floor(Math.random() * 1e6)}, '2090-01-01', now())`;
      await tx`insert into accounts (id, type, name, created_by)
        values (${ids.account}, 'farm', ${`Orders farm ${tag}`}, ${gm.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${ids.account}, ${E}, ${gm.id}, ${gm.id}),
               (${newId()}, ${ids.account}, 1, ${gm.id}, ${gm.id})`;
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, created_by)
        select ${ids.lead}, ${E}, ${ids.account}, st.pipeline_id, st.id, ${gm.id}, ${gm.id}
          from pipeline_stages st where st.kind = 'open' order by st.position, st.id limit 1`;
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id,
                 price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, state, accepted_via,
                 subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
        values (${ids.quote}, ${E}, ${`W${tag}/Q/1`}, '2098-99', ${ids.lead}, ${ids.account}, ${tier.id},
                ${list}, 'none', '08', 'intra', now() + interval '15 days', 'accepted', 'whatsapp_reply',
                ${QUOTE}, 0, 0, 0, 0, 0, ${QUOTE}, ${gm.id})`;
      const order = (id: string, entityId: number, no: string, quoted: boolean) =>
        tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id,
             account_type, tier_id, place_of_supply_state, supply_kind, state, confirmed_at, confirmed_by,
             subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
           values (${id}, ${entityId}, ${no}, '2098-99', ${quoted ? ids.quote : null},
                   ${quoted ? ids.lead : null}, ${ids.account}, 'farm', ${tier.id}, '08', 'intra',
                   'confirmed', now(), ${gm.id}, ${GRAND}, 0, 0, 0, 0, 0, ${GRAND}, ${gm.id})`;
      await order(ids.order, E, soNo, true);
      await order(ids.elsewhere, 1, `W${tag}/SO/2`, false);
      await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku,
                 description, unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value, cgst,
                 sgst, igst, line_total)
        values (${newId()}, ${E}, ${ids.order}, 1, ${ids.item}, ${`WOP-${tag}`}, ${`Orders pump ${tag}`},
                'nos', 1, ${LINE}, '8413', ${rate}, 12.00, ${LINE}, 0, 0, 0, ${LINE})`;
      await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                 paid_amount, due_rule, state, created_by)
        values (${newId()}, ${E}, ${ids.order}, 1, 'balance', 'Balance', ${DUE}, 0, 'before_dispatch',
                'pending', ${gm.id})`;
    }),
  );
});

afterAll(async () => {
  await closeAuthDb();
  await closeOutboxDb();
  await closeDb();
});

function as(who: Principal): void {
  request.principal = who;
}

/** What a page hands on: every prop of every element of its tree, which is what the browser gets. */
function propsOf(node: unknown): unknown[] {
  if (Array.isArray(node)) return node.flatMap(propsOf);
  if (node === null || typeof node !== 'object') return [node];
  if ('props' in node && 'type' in node) {
    return Object.values(node.props as Record<string, unknown>).flatMap(propsOf);
  }
  return [node];
}

const orderPage = (orderId = ids.order, entityId = E) =>
  OrderPage({ params: Promise.resolve({ entityId: String(entityId), orderId }) });
const ordersPage = (show?: string) =>
  OrdersPage({ searchParams: Promise.resolve(show === undefined ? {} : { show }) });

/** The figures, and the ids that lead to the quote and the lead, found in what a caller was given. */
function leaks(given: unknown): string[] {
  const text = JSON.stringify(given);
  return [
    ...forbiddenFields(given, {
      keys: [
        'grandTotal',
        'totals',
        'unitPrice',
        'lineTotal',
        'taxableValue',
        'quoteId',
        'quoteNo',
      ],
      texts: TEXTS,
    }),
    ...[ids.quote, ids.lead, ids.account, `W${tag}/Q/1`, '₹'].filter((x) => text.includes(x)),
  ];
}

describe('the Inventory Manager on Orders', () => {
  it('is handed the list without a price, and the General Manager the full one', async () => {
    as(im);
    const list = propsOf(await ordersPage());
    expect(JSON.stringify(list)).toContain(soNo);
    expect(leaks(list)).toEqual([]);
    expect(leaks(propsOf(await ordersPage('confirmed')))).toEqual([]);

    as(gm);
    const full = propsOf(await ordersPage());
    expect(JSON.stringify(full)).toContain(soNo);
    expect(leaks(full)).toContainEqual(expect.stringContaining('grandTotal'));
  });

  it('is handed the page of a quote’s order without a price, and what it waits for', async () => {
    as(im);
    const page = propsOf(await orderPage());
    const text = JSON.stringify(page);
    expect(text).toContain(soNo);
    expect(text).toContain(`Orders pump ${tag}`);
    expect(text).toContain('"waits":["payment"]');
    expect(leaks(page)).toEqual([]);

    as(gm);
    const full = leaks(propsOf(await orderPage()));
    for (const field of ['grandTotal', 'lineTotal', 'quoteId']) {
      expect(full).toContainEqual(expect.stringContaining(field));
    }
  });

  it('gets the not-found screen for another company’s order of the same customer', async () => {
    as(im);
    await expect(orderPage(ids.elsewhere, 1)).rejects.toThrow('not found');
    await expect(orderPage(ids.elsewhere, E)).rejects.toThrow('not found');
    await expect(orderPage(newId())).rejects.toThrow('not found');
  });

  it('gets no amount from an action, a refusal or the search', async () => {
    as(im);
    const answers = [
      await listOrdersWithoutPrices({ q: `W${tag}`, limit: 50 }),
      await getOrderWithoutPrices({ entityId: E, orderId: ids.order }),
      await searchPalette({ q: soNo }),
      // The full reads answer this order to nobody without its lead.
      await listOrders({ q: `W${tag}`, limit: 50 }),
      await getOrder({ entityId: E, orderId: ids.order }),
      await getOrderWithoutPrices({ entityId: 1, orderId: ids.elsewhere }),
      await listOrdersWithoutPrices({ q: 'x' }),
    ];
    expect(answers.map((a) => a.ok)).toEqual([true, true, true, true, false, false, false]);
    expect(answers[0]).toMatchObject({ data: { items: [{ id: ids.order }] } });
    expect(answers[2]).toMatchObject({ data: { orders: [{ id: ids.order, soNo }] } });
    expect(answers[3]).toMatchObject({ data: { items: [] } });
    expect(leaks(answers)).toEqual([]);
  });

  it('refuses the form without prices to a role that sends no goods', async () => {
    for (const role of ['store_manager', 'tele_caller_lc', 'accounts', 'hr_admin'] as const) {
      as(await createTestPrincipal(role, [E]));
      expect(await listOrdersWithoutPrices({ limit: 5 })).toMatchObject({ error: 'forbidden' });
      expect(await getOrderWithoutPrices({ entityId: E, orderId: ids.order })).toMatchObject({
        error: 'forbidden',
      });
    }
  });
});
