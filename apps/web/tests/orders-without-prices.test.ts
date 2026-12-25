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
import { createTranslator } from 'next-intl';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import en from '../messages/en.json';

// What the server actions of Orders and the search answer whoever sends the goods and reads no lead,
// walked for money. The signed-in caller is a stand-in; the actions and the database are real. Which
// of the reads a page makes is `src/app/(bos)/orders/pages.test.tsx`, and the rendered page's own
// source is read by the journey (`e2e/orders-without-prices.spec.ts`).

const request = vi.hoisted((): { principal: Principal | undefined } => ({ principal: undefined }));

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: 'paletteFound') =>
    Promise.resolve(createTranslator({ locale: 'en', messages: en, namespace })),
}));
vi.mock('../src/auth/current-principal', () => ({
  ACTIVE_ENTITY_COOKIE: 'entity',
  currentPrincipal: () => Promise.resolve(request.principal),
  currentPrincipalQuietly: () => Promise.resolve(request.principal),
  currentSession: () => Promise.resolve(undefined),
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

const { getOrder, getOrderWithoutPrices, listOrderView, listOrderViewWithoutPrices } =
  await import('../src/actions/orders');
const { searchPalette } = await import('../src/actions/search');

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

describe('the Inventory Manager’s answers on Orders', () => {
  it('finds the order in the list and opens it, where the General Manager reads its amounts', async () => {
    as(im);
    expect(await getOrderWithoutPrices({ entityId: E, orderId: ids.order })).toMatchObject({
      ok: true,
      data: { soNo, waits: ['payment'], lines: [{ description: `Orders pump ${tag}` }] },
    });
    as(gm);
    const full = leaks([
      await listOrderView({ view: 'all', q: `W${tag}`, limit: 50 }),
      await getOrder({ entityId: E, orderId: ids.order }),
    ]);
    // The walk sees money where there is some.
    for (const field of ['grandTotal', 'lineTotal', 'quoteId']) {
      expect(full).toContainEqual(expect.stringContaining(field));
    }
  });

  it('gets no amount from an action, a refusal or the search', async () => {
    as(im);
    const palette = await searchPalette({ q: soNo });
    if (!palette.ok) throw new Error('the search was refused');
    // The box also finds the customer, by the spelling of the name: this role reads customers, so
    // that hit may carry the customer's id, and it is walked for the rest on its own.
    const { customers, ...rest } = palette.data.found;
    const words = Object.entries(palette.data.words);
    const ofCustomer = ([id]: [string, unknown]) => id.startsWith('customer-');
    const answers = [
      await listOrderViewWithoutPrices({ view: 'all', q: `W${tag}`, limit: 50 }),
      await getOrderWithoutPrices({ entityId: E, orderId: ids.order }),
      { ok: true, data: { found: rest, words: words.filter((w) => !ofCustomer(w)) } },
      // The full views are refused to whoever reads no order's amounts, and the order is not there.
      await listOrderView({ view: 'all', q: `W${tag}`, limit: 50 }),
      await getOrder({ entityId: E, orderId: ids.order }),
      await getOrderWithoutPrices({ entityId: 1, orderId: ids.elsewhere }),
      await listOrderViewWithoutPrices({ q: 'x' }),
    ];
    expect(answers.map((a) => a.ok)).toEqual([true, true, true, false, false, false, false]);
    expect(answers[0]).toMatchObject({
      data: { items: [{ id: ids.order, wait: 'payment' }], counts: { attention: 1, all: 1 } },
    });
    expect(answers[2]).toMatchObject({ data: { found: { orders: [{ id: ids.order, soNo }] } } });
    expect(answers[3]).toMatchObject({ error: 'forbidden' });
    expect(leaks(answers)).toEqual([]);
    const customer = leaks({ customers, words: words.filter(ofCustomer) });
    expect(customer.filter((x) => x !== ids.account)).toEqual([]);
  });

  it('refuses the form without prices to a role that sends no goods', async () => {
    for (const role of ['store_manager', 'tele_caller_lc', 'accounts', 'hr_admin'] as const) {
      as(await createTestPrincipal(role, [E]));
      expect(await listOrderViewWithoutPrices({ limit: 5 })).toMatchObject({ error: 'forbidden' });
      expect(await getOrderWithoutPrices({ entityId: E, orderId: ids.order })).toMatchObject({
        error: 'forbidden',
      });
    }
  });
});
