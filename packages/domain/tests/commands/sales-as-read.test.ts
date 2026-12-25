import {
  DomainError,
  newId,
  type ConfirmSalesOrderDto,
  type Principal,
  type RoleKey,
  type SalesOrderDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestVoicePrincipal,
  principalFor,
  testPhone,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand } from '../../src/command/execute';
import { createLead } from '../../src/commands/crm/create-lead';
import { recordSizing } from '../../src/commands/crm/record-sizing';
import { setAccountTier } from '../../src/commands/crm/set-account-tier';
import { approvePriceList, createPriceList } from '../../src/commands/pricing/price-lists';
import { setPrice } from '../../src/commands/pricing/set-price';
import { cancelSalesOrder } from '../../src/commands/sales/cancel-order';
import { confirmSalesOrder } from '../../src/commands/sales/confirm-order';
import { createSalesOrder } from '../../src/commands/sales/create-order';
import { createQuote } from '../../src/commands/sales/create-quote';
import { recordDealerOutstanding, setDealerTerms } from '../../src/commands/sales/dealer-credit';
import { releaseCredit } from '../../src/commands/sales/release-credit';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { getSalesOrder } from '../../src/queries/sales/list-orders';
import { readDealerOrderCredit } from '../../src/queries/sales/order-credit';
import { previewSalesOrder } from '../../src/queries/sales/order-facts';
import { previewQuote } from '../../src/queries/sales/quote-builder';
import { asShown } from '../as-shown';
import { heldCommand, meets } from '../held-command';

// What a person read is what happens, on the pages of quotes and orders: each case reads the page,
// lets another person's real command commit (or stand open), and then presses. Prices, terms and
// dealers are made for this file, never a client figure.
const E = 4;
const RUN = testTag(8);
const today = () => istCalendarDate(new Date());

let teamId: string;
let lc: Principal;
let gm: Principal;
let exec: Principal;
let accounts: Principal;
const moduleItem = newId();
const taxRate = newId();
const tiers: string[] = [];

/** A press, with what its page shows for the prices and the terms this file sets up with. */
const act = async <T>(who: Principal, command: AnyCommand, input: unknown): Promise<T> =>
  (await executeCommand(who, { entityIds: [E] }, command, await asShown(who, command, input))) as T;

/** What a press came to: the refusal's code, reason and the facts it hands back. */
async function refused(pressed: Promise<unknown>) {
  const error: unknown = await pressed.then(
    () => undefined,
    (e: unknown) => e,
  );
  if (!(error instanceof DomainError)) {
    throw new Error('the press was not refused', { cause: error });
  }
  const { reason, asRead } = error.details as { reason?: unknown; asRead?: unknown };
  return { code: error.code, reason, asRead };
}

/** A price tier of its own, with the module at a price since April. */
async function market(price: string) {
  const tier = newId();
  const code = `as_read_${RUN.toLowerCase()}_${String(tiers.length)}`;
  tiers.push(tier);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // The guard and change-log triggers are off for this transaction only.
      await tx`set local session_replication_role = replica`;
      const list = newId();
      await tx`insert into price_tiers (id, code, name) values (${tier}, ${code}, ${`As read ${code}`})`;
      await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, approved_by, approved_at)
        values (${list}, ${tier}, ${E}, 1, '2026-04-01', ${exec.id}, now())`;
      await tx`insert into price_list_items (id, price_list_id, item_id, price)
        values (${newId()}, ${list}, ${moduleItem}, ${price})`;
    }),
  );
  return { tier, code };
}

/** The tier's next price list, from today, drafted and ready for the Executive's approval. */
async function nextList(code: string, price: string): Promise<string> {
  const list = await act<{ id: string }>(exec, createPriceList, {
    tierCode: code,
    entityId: E,
    effectiveFrom: today(),
  });
  await act(exec, setPrice, { priceListId: list.id, itemId: moduleItem, price });
  return list.id;
}

async function dealer(tier: string): Promise<string> {
  const id = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, tier_id, created_by)
        values (${id}, 'dealer', ${`As read dealer ${RUN}`}, ${tier}, ${lc.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${newId()}, ${id}, ${E}, ${lc.id}, ${teamId}, ${lc.id})`;
    }),
  );
  return id;
}

const lines = (modules: number) => [{ itemId: moduleItem, qty: String(modules) }];
const ordersOf = (accountId: string) =>
  asMigrator(
    (m) => m<{ total: string; state: string }[]>`
      select grand_total::text as total, state from sales_orders
       where account_id = ${accountId} order by created_at`,
  );
const quotesOf = (leadId: string) =>
  asMigrator(
    (m) => m<{ total: string }[]>`
      select grand_total::text as total from quotes where opportunity_id = ${leadId}
       order by created_at`,
  );

/** What the order form shows before Make the order, as the press sends it. */
async function orderForm(accountId: string, modules: number) {
  const draft = { entityId: E, accountId, lines: lines(modules) };
  const { totals } = await asPrincipal(lc, (ctx) => previewSalesOrder(ctx, draft));
  return { ...draft, seen: { grandTotal: totals.grandTotal } };
}
async function dealerOrder(accountId: string, modules: number): Promise<SalesOrderDto> {
  return act<SalesOrderDto>(lc, createSalesOrder, await orderForm(accountId, modules));
}
const confirm = (orderId: string) =>
  act<ConfirmSalesOrderDto>(lc, confirmSalesOrder, { entityId: E, orderId });

/** What the question before a release says, as the press sends it. */
async function releaseQuestion(accountId: string, orderId: string, who: Principal = exec) {
  const box = await asPrincipal(who, (ctx) =>
    readDealerOrderCredit(ctx, { entityId: E, accountId, orderId }),
  );
  if (box === null) throw new Error('whoever releases reads no credit of this dealer');
  const { owesWithOrder, limit, creditDays, oldestInvoiceNo } = box;
  return {
    entityId: E,
    orderId,
    reason: 'The dealer paid by cheque today',
    seen: { owesWithOrder, limit, creditDays, oldestInvoiceNo },
  };
}

beforeAll(async () => {
  teamId = await createTestTeam(E, 'as read team');
  lc = await createTestPrincipal('tele_caller_lc', [E], { teamId });
  gm = await createTestPrincipal('general_manager', [E]);
  exec = await createTestPrincipal('executive');
  accounts = await createTestPrincipal('accounts', [E]);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into items (id, sku, name, category, hsn, unit, is_dcr, specs_json) values
        (${moduleItem}, ${`AR-${RUN}`}, ${`as read module ${RUN}`}, 'solar_module', '8541', 'nos', true,
         ${tx.json({ wp: 540 })})`;
      await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref)
        values (${taxRate}, ${moduleItem}, 12.00, '2026-04-01', 'as read test')`;
    }),
  );
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // The guard triggers are off for this transaction only.
      await tx`set local session_replication_role = replica`;
      await tx`delete from tax_rates where item_id = ${moduleItem}`;
      await tx`update price_lists set archived_at = now() where tier_id = any (${tiers}::uuid[])`;
      await tx`update price_tiers set is_active = false, archived_at = now()
                where id = any (${tiers}::uuid[])`;
      await tx`update items set is_active = false, archived_at = now() where id = ${moduleItem}`;
    }),
  );
  await closeDb();
});

describe('a total is made as it was read', () => {
  it('refuses an order at another total than the form showed, and makes it at the new one', async () => {
    const { tier, code } = await market('12000.00');
    const customer = await dealer(tier);
    const form = await orderForm(customer, 5);
    expect(form.seen).toEqual({ grandTotal: '67200.00' });
    // The Executive approves the next list while the form is open: 5 modules now come to 84,000.
    await act(exec, approvePriceList, { priceListId: await nextList(code, '15000.00') });

    expect(await refused(act(lc, createSalesOrder, form))).toEqual({
      code: 'conflict',
      reason: 'changed_since_read',
      asRead: { changed: ['grandTotal'], by: null, at: null, now: { grandTotal: '84000.00' } },
    });
    expect(await ordersOf(customer)).toEqual([]);
    // Read again and pressed again, it is made at the total that was read.
    const made = await act<SalesOrderDto>(lc, createSalesOrder, {
      ...form,
      seen: { grandTotal: '84000.00' },
    });
    expect(made.totals.grandTotal).toBe('84000.00');
    expect(await ordersOf(customer)).toEqual([{ total: '84000.00', state: 'draft' }]);
  });

  it('refuses it at another tax too, the price unchanged', async () => {
    const { tier } = await market('12000.00');
    const customer = await dealer(tier);
    const form = await orderForm(customer, 1);
    const changeRate = (pct: string) =>
      asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`update tax_rates set rate_pct = ${pct} where id = ${taxRate}`;
        }),
      );
    await changeRate('18.00');
    try {
      expect(await refused(act(lc, createSalesOrder, form))).toMatchObject({
        reason: 'changed_since_read',
        asRead: { now: { grandTotal: '14160.00' } },
      });
    } finally {
      await changeRate('12.00');
    }
    expect(await ordersOf(customer)).toEqual([]);
  });

  it('makes it at the total read when it meets the approval, and not after', async () => {
    const { tier, code } = await market('12000.00');
    const customer = await dealer(tier);
    const form = await orderForm(customer, 5);
    const priceListId = await nextList(code, '15000.00');
    const approval = await heldCommand(
      exec,
      approvePriceList,
      await asShown(exec, approvePriceList, { priceListId }),
    );
    const met = await meets(approval, () => act<SalesOrderDto>(lc, createSalesOrder, form));
    // The order was priced before the new list was approved: it is made, and at what was read.
    expect(met).toMatchObject({ other: { totals: { grandTotal: '67200.00' } } });
    expect(await refused(act(lc, createSalesOrder, form))).toMatchObject({
      reason: 'changed_since_read',
    });
    expect(await ordersOf(customer)).toEqual([{ total: '67200.00', state: 'draft' }]);
  });

  it('refuses a quote the same way, and one of a person or a voice session with no total', async () => {
    const { tier, code } = await market('12000.00');
    const lead = await act<{ id: string; account: { id: string } }>(lc, createLead, {
      entityId: E,
      pipelineKey: 'residential_rooftop',
      contact: { name: 'As read customer', phone: testPhone() },
      account: { type: 'household' },
      site: { type: 'rooftop', village: 'As read village' },
    });
    await act(exec, setAccountTier, {
      entityId: E,
      accountId: lead.account.id,
      tierId: tier,
      seen: { tierId: null },
    });
    await act(lc, recordSizing, {
      entityId: E,
      opportunityId: lead.id,
      sizing: {
        kind: 'rooftop',
        inputs: { monthlyUnitsKwh: 300, roofAreaSqm: 40, sanctionedLoadKw: 5 },
      },
    });
    const draft = { entityId: E, opportunityId: lead.id, lines: lines(5) };
    const shown = await asPrincipal(lc, (ctx) => previewQuote(ctx, draft));
    expect(shown.totals.grandTotal).toBe('67200.00');
    await act(exec, approvePriceList, { priceListId: await nextList(code, '15000.00') });

    expect(
      await refused(act(lc, createQuote, { ...draft, seen: { grandTotal: '67200.00' } })),
    ).toEqual({
      code: 'conflict',
      reason: 'changed_since_read',
      asRead: { changed: ['grandTotal'], by: null, at: null, now: { grandTotal: '84000.00' } },
    });
    const voice = await createTestVoicePrincipal('tele_caller_lc', [E], { id: lc.id });
    for (const who of [lc, voice]) {
      expect(await refused(act(who, createQuote, draft))).toMatchObject({ code: 'conflict' });
    }
    expect(await quotesOf(lead.id)).toEqual([]);
    await act(lc, createQuote, { ...draft, seen: { grandTotal: '84000.00' } });
    expect(await quotesOf(lead.id)).toEqual([{ total: '84000.00' }]);
  });
});

describe('a release is of the debt that was read', () => {
  /** Two orders of 13,440.00 held under a limit of 20,000.00, with nothing else owed. */
  async function twoHeld(limit = '20000.00') {
    const { tier } = await market('12000.00');
    const customer = await dealer(tier);
    const other = await dealerOrder(customer, 1);
    const mine = await dealerOrder(customer, 1);
    // The figure that holds both is taken back once they are held.
    await act(accounts, setDealerTerms, {
      entityId: E,
      accountId: customer,
      creditLimit: '1.00',
      creditDays: 30,
    });
    for (const { id } of [other, mine]) expect((await confirm(id)).outcome).toBe('held');
    await act(accounts, setDealerTerms, {
      entityId: E,
      accountId: customer,
      creditLimit: limit,
      creditDays: 30,
    });
    return { customer, other: other.id, mine: mine.id };
  }
  const releaseOf = (orderId: string) =>
    asMigrator(
      (m) => m<{ held: boolean; released: boolean }[]>`
        select credit_held_at is not null as held, credit_released_at is not null as released
          from sales_orders where id = ${orderId}`,
    );

  it('refuses a debt that grew since the question was read, with what they owe now', async () => {
    const { customer, other, mine } = await twoHeld();
    const question = await releaseQuestion(customer, mine);
    expect(question.seen).toEqual({
      owesWithOrder: '13440.00',
      limit: '20000.00',
      creditDays: 30,
      oldestInvoiceNo: null,
    });
    // Another person releases and confirms the dealer's other order meanwhile.
    await act(exec, releaseCredit, await releaseQuestion(customer, other));
    expect((await confirm(other)).outcome).toBe('confirmed');

    expect(await refused(act(exec, releaseCredit, question))).toEqual({
      code: 'conflict',
      reason: 'changed_since_read',
      asRead: {
        changed: ['owesWithOrder'],
        by: null,
        at: null,
        now: { ...question.seen, owesWithOrder: '26880.00' },
      },
    });
    expect(await releaseOf(mine)).toEqual([{ held: true, released: false }]);
    const again = await releaseQuestion(customer, mine);
    expect(again.seen.owesWithOrder).toBe('26880.00');
    await act(exec, releaseCredit, again);
    expect(await releaseOf(mine)).toEqual([{ held: false, released: true }]);
  });

  it('waits for a confirmation of the same dealer that stands open, then refuses', async () => {
    const { customer, other, mine } = await twoHeld();
    const question = await releaseQuestion(customer, mine);
    await act(exec, releaseCredit, await releaseQuestion(customer, other));
    const confirmation = await heldCommand(lc, confirmSalesOrder, { entityId: E, orderId: other });
    const met = await meets(confirmation, () => act(exec, releaseCredit, question));
    expect(met).toMatchObject({
      held: { outcome: 'confirmed' },
      waited: true,
      refused: 'changed_since_read',
    });
    expect(await releaseOf(mine)).toEqual([{ held: true, released: false }]);
  });

  it('refuses other terms and another unpaid invoice, and asks nothing for a smaller debt', async () => {
    const { customer, mine } = await twoHeld();
    const owed = (outstanding: string, invoice: string | null) =>
      act(accounts, recordDealerOutstanding, {
        entityId: E,
        accountId: customer,
        outstanding,
        oldestUnpaidInvoiceDate: invoice === null ? null : '2026-04-02',
        oldestUnpaidInvoiceNo: invoice,
        asOf: today(),
      });
    await owed('50000.00', 'RCREF/SI/TEST/0101');
    const question = await releaseQuestion(customer, mine);
    expect(question.seen).toMatchObject({
      owesWithOrder: '63440.00',
      oldestInvoiceNo: 'RCREF/SI/TEST/0101',
    });
    await act(accounts, setDealerTerms, {
      entityId: E,
      accountId: customer,
      creditLimit: '10000.00',
      creditDays: 15,
    });
    expect(await refused(act(exec, releaseCredit, question))).toMatchObject({
      asRead: { changed: ['limit', 'creditDays'], now: { limit: '10000.00', creditDays: 15 } },
    });
    const second = await releaseQuestion(customer, mine);
    await owed('50000.00', 'RCREF/SI/TEST/0102');
    expect(await refused(act(exec, releaseCredit, second))).toMatchObject({
      asRead: { changed: ['oldestInvoiceNo'] },
    });
    // The dealer pays a part: less than was agreed to, so it is released.
    const third = await releaseQuestion(customer, mine);
    await owed('20000.00', 'RCREF/SI/TEST/0102');
    await act(exec, releaseCredit, third);
    expect(await releaseOf(mine)).toEqual([{ held: false, released: true }]);
  });

  it('is released by a role an Executive gave the release to, which makes and confirms no orders', async () => {
    for (const role of ['accounts', 'project_manager'] as const) {
      const { customer, mine } = await twoHeld();
      const as = await createTestPrincipal(role, [E]);
      const given: Principal = {
        ...as,
        permissions: [...as.permissions, { key: 'sales.credit.release', scope: 'all' }],
      };
      // Without the release, the question's figures are no answer to them.
      await expect(releaseQuestion(customer, mine, as), role).rejects.toMatchObject({
        code: 'forbidden',
      });
      const question = await releaseQuestion(customer, mine, given);
      expect(question.seen, role).toMatchObject({ owesWithOrder: '13440.00', limit: '20000.00' });
      // Of the dealer alone, or once the order waits no more, they are told no more than before.
      const box = (orderId?: string) =>
        asPrincipal(given, (ctx) =>
          readDealerOrderCredit(ctx, {
            entityId: E,
            accountId: customer,
            ...(orderId === undefined ? {} : { orderId }),
          }),
        );
      await expect(box(), role).rejects.toMatchObject({ code: 'forbidden' });
      await act(given, releaseCredit, question);
      expect(await releaseOf(mine), role).toEqual([{ held: false, released: true }]);
      await expect(box(mine), role).rejects.toMatchObject({ code: 'forbidden' });
    }
  });

  it('is not stopped by an invoice number as long as an Aadhaar number', async () => {
    const { customer, mine } = await twoHeld();
    // As a figure from the books may hold it: what a person types is masked when it is saved.
    await asMigrator(
      (m) => m`insert into dealer_outstanding (id, entity_id, account_id, outstanding,
                 oldest_unpaid_invoice_date, oldest_unpaid_invoice_no, as_of, entered_by)
               values (${newId()}, ${E}, ${customer}, 0, '2026-04-02', '234567890124', ${today()}, ${accounts.id})`,
    );
    const question = await releaseQuestion(customer, mine);
    expect(question.seen.oldestInvoiceNo).toBe('234567890124');
    await act(exec, releaseCredit, question);
    expect(await releaseOf(mine)).toEqual([{ held: false, released: true }]);
  });
});

describe('a cancellation is of the order that was read', () => {
  const cancellation = (orderId: string, state: string) => ({
    entityId: E,
    orderId,
    reason: 'Entered twice',
    seen: { state },
  });
  async function draft() {
    const { tier } = await market('12000.00');
    const customer = await dealer(tier);
    await act(accounts, setDealerTerms, {
      entityId: E,
      accountId: customer,
      creditLimit: '900000.00',
      creditDays: 30,
    });
    return { customer, order: await dealerOrder(customer, 1) };
  }

  it('refuses an order confirmed since, naming who and where it stands now', async () => {
    const { customer, order } = await draft();
    expect((await confirm(order.id)).outcome).toBe('confirmed');
    expect(await refused(act(gm, cancelSalesOrder, cancellation(order.id, 'draft')))).toMatchObject(
      {
        code: 'conflict',
        reason: 'changed_since_read',
        asRead: {
          changed: ['state'],
          by: { kind: 'person' },
          now: { state: 'confirmed' },
        },
      },
    );
    expect(await ordersOf(customer)).toEqual([{ total: '13440.00', state: 'confirmed' }]);
    await act(gm, cancelSalesOrder, cancellation(order.id, 'confirmed'));
    expect(await ordersOf(customer)).toEqual([{ total: '13440.00', state: 'cancelled' }]);
  });

  it('waits for a confirmation that stands open, then refuses', async () => {
    const { customer, order } = await draft();
    const confirmation = await heldCommand(lc, confirmSalesOrder, {
      entityId: E,
      orderId: order.id,
    });
    const met = await meets(confirmation, () =>
      act(gm, cancelSalesOrder, cancellation(order.id, 'draft')),
    );
    expect(met).toMatchObject({ waited: true, refused: 'changed_since_read' });
    expect(await ordersOf(customer)).toEqual([{ total: '13440.00', state: 'confirmed' }]);
  });

  it('says that an order already cancelled cannot be, in the order’s own words', async () => {
    const { order } = await draft();
    await act(gm, cancelSalesOrder, cancellation(order.id, 'draft'));
    expect(await refused(act(gm, cancelSalesOrder, cancellation(order.id, 'draft')))).toMatchObject(
      { reason: 'sales_order_transition_not_allowed' },
    );
  });
});

describe('why an order waits for credit, by role', () => {
  it('goes to whoever reads the dealer’s credit box or decides a release, and to nobody else', async () => {
    const { tier } = await market('12000.00');
    const customer = await dealer(tier);
    await act(accounts, setDealerTerms, {
      entityId: E,
      accountId: customer,
      creditLimit: '20000.00',
      creditDays: 30,
    });
    await act(accounts, recordDealerOutstanding, {
      entityId: E,
      accountId: customer,
      outstanding: '16725.00',
      oldestUnpaidInvoiceDate: null,
      oldestUnpaidInvoiceNo: null,
      asOf: today(),
    });
    const order = await dealerOrder(customer, 1);
    const held = await confirm(order.id);
    const read = (who: Principal) =>
      asPrincipal(who, (ctx) => getSalesOrder(ctx, { entityId: E, orderId: order.id }));
    const figures = { reason: 'credit_limit_exceeded', limit: '20000.00', exposure: '30165.00' };
    const waits = {
      reason: null,
      heldAt: held.order.creditHold?.heldAt,
      lifted: false,
      limit: null,
      exposure: null,
      invoiceNo: null,
      invoiceAgeDays: null,
      creditDays: null,
    };

    // The dealer's own person reads the box, and the confirmation answers them as the page does.
    expect(held.order.creditHold).toMatchObject(figures);
    for (const [role, who] of Object.entries({ lc, gm, exec })) {
      expect((await read(who)).creditHold, role).toMatchObject(figures);
    }
    const without: RoleKey[] = [
      'accounts',
      'project_manager',
      'tele_caller_cc',
      'field_engineer',
      'inventory_manager',
      'store_manager',
      'hr_admin',
    ];
    const answers: string[] = [];
    for (const role of without) {
      const who = await createTestPrincipal(role, [E], { teamId });
      const answer = await read(who).then(
        (o) => o.creditHold,
        (e: unknown) => (e as DomainError).code,
      );
      if (typeof answer === 'string' || answer === null) continue;
      expect(answer, role).toEqual(waits);
      answers.push(role);
    }
    // The roles that read the order are really among them.
    expect(answers).toEqual(expect.arrayContaining(['accounts']));
    // A voice session and an assistant of a person who may, read none.
    const voice = await createTestVoicePrincipal('executive', [E], { id: exec.id });
    const assistants = [voice, principalFor('agent:chief', [E])];
    for (const who of assistants) {
      const answer = await read(who).then(
        (o) => JSON.stringify(o),
        () => '',
      );
      expect(answer).not.toMatch(/30165|20000\.00|credit_limit/);
    }
  });

  it('is of today: what is owed now, and once the dues are paid that nothing holds it', async () => {
    const { tier } = await market('12000.00');
    const customer = await dealer(tier);
    const owes = (outstanding: string) =>
      act(accounts, recordDealerOutstanding, {
        entityId: E,
        accountId: customer,
        outstanding,
        oldestUnpaidInvoiceDate: null,
        oldestUnpaidInvoiceNo: null,
        asOf: today(),
      });
    await act(accounts, setDealerTerms, {
      entityId: E,
      accountId: customer,
      creditLimit: '20000.00',
      creditDays: 30,
    });
    await owes('16725.00');
    const order = await dealerOrder(customer, 1);
    await confirm(order.id);
    const read = (who: Principal) =>
      asPrincipal(who, (ctx) => getSalesOrder(ctx, { entityId: E, orderId: order.id }));

    await owes('8000.00');
    for (const who of [lc, exec]) {
      expect((await read(who)).creditHold).toMatchObject({ lifted: false, exposure: '21440.00' });
    }
    await owes('1000.00');
    const lifted = { lifted: true, reason: null, exposure: null, limit: null };
    for (const who of [lc, gm, exec]) {
      expect(await read(who)).toMatchObject({ creditHold: lifted, canConfirm: true });
    }
    // Accounts entered the dues: they read that nothing holds it, and confirm nothing.
    expect(await read(accounts)).toMatchObject({ creditHold: lifted, canConfirm: false });
    // Somebody who reads the order and none of the credit reads that it waits, and no more.
    const reader = {
      ...gm,
      permissions: gm.permissions.filter(
        (p) => !['sales.order.create', 'sales.order.confirm'].includes(p.key),
      ),
    };
    expect((await read(reader)).creditHold).toMatchObject({ lifted: false, reason: null });
  });
});
