import {
  newId,
  PAYMENTS_DUE_VIEWS,
  type ListPaymentsDueInput,
  type PaymentsDuePageDto,
  type PaymentsDueView,
  type Principal,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  dueMilestone,
  PIPELINE_SEED,
  principalFor,
  stageId,
  testPhone,
  testTag,
  tierId,
  whatsappChannel,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { toPaise } from '../../src/money/paise';
import { readAgeing } from '../../src/queries/finance/ageing';
import {
  listPaymentsDue,
  readCustomerDues,
  readCustomerReach,
} from '../../src/queries/finance/payments-due';

/**
 * Payments due as a list a person works from, what one customer owes, and how they are reached
 * (docs/runs/phase7/vs-money.md points 3 and 4, reads 1 to 3): each tab's count and sum are its own
 * rows', page after page, under a search and without one; a Lead Converter reads their own orders,
 * a Sales Lead their team's, nobody another company's. Company 4's customers of this file, with the
 * clock in 2098; every name, number and amount is a synthetic test value.
 */

const E = 4;
const OTHER = 1;
const AT = new Date('2098-09-01T06:00:00Z');
const TODAY = '2098-09-01';
const RUN = testTag(8);
const VILLAGE = `Village ${RUN}`;

const plus = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const daysAgo = (days: number) => plus(TODAY, -days);
const sum = (amounts: readonly string[]): bigint =>
  amounts.reduce((total, a) => total + toPaise(a), 0n);

interface Customer {
  accountId: string;
  contactId: string;
  name: string;
  e164: string;
}

let teamId: string;
let lead: Principal;
let converter: Principal;
let colleague: Principal;
let outsider: Principal;
let exec: Principal;
let gm: Principal;
let accounts: Principal;
let accountsOther: Principal;

/** A customer of company 4 whose relationship `owner` holds, with a contact, a phone and a site. */
async function customer(
  owner: Principal,
  options: { name?: string; dealer?: boolean; dnd?: boolean; village?: string } = {},
): Promise<Customer> {
  const [accountId, contactId] = [newId(), newId()];
  const name = options.name ?? `Due ${RUN} ${accountId.slice(-6)}`;
  const e164 = `+91${testPhone()}`;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${accountId}, ${options.dealer === true ? 'dealer' : 'farm'}, ${name}, ${owner.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${newId()}, ${accountId}, ${E}, ${owner.id}, ${owner.teamId ?? null}, ${owner.id})`;
      await tx`insert into contacts (id, name, created_by) values (${contactId}, ${`Contact ${name}`}, ${owner.id})`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by)
        values (${accountId}, ${contactId}, 'owner', ${owner.id})`;
      await tx`insert into contact_phones (id, contact_id, e164, is_primary, is_dnd, created_by)
        values (${newId()}, ${contactId}, ${e164}, true, ${options.dnd === true}, ${owner.id})`;
      await tx`insert into customer_sites (id, account_id, type, village, created_by)
        values (${newId()}, ${accountId}, 'borewell', ${options.village ?? VILLAGE}, ${owner.id})`;
    }),
  );
  return { accountId, contactId, name, e164 };
}

const owes = (
  c: Customer,
  owner: Principal,
  options: Omit<Parameters<typeof dueMilestone>[1], 'dueOn'> & { days: number },
) => {
  const { days, ...rest } = options;
  return dueMilestone(
    { entityId: E, accountId: c.accountId, owner },
    { ...rest, dueOn: daysAgo(days) },
  );
};

/** An order of the customer that came from a lead of `owner`, with one payment due. */
async function owesOnLead(c: Customer, owner: Principal, amount: string): Promise<string> {
  const [orderId, leadId] = [newId(), newId()];
  const [pipeline] = PIPELINE_SEED;
  if (pipeline === undefined) throw new Error('no pipeline');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // The quote itself is not what is read here, so the order names one that does not exist.
      await tx`set local session_replication_role = replica`;
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id,
                 team_id, created_by)
        values (${leadId}, ${E}, ${c.accountId}, ${pipeline.id}, ${stageId(1, 1)},
                ${owner.id}, ${owner.teamId ?? null}, ${owner.id})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id,
                 account_type, tier_id, place_of_supply_state, supply_kind, state, confirmed_at, confirmed_by,
                 subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
        values (${orderId}, ${E}, ${`PD/${orderId.slice(-8)}`}, '2098-99', ${newId()}, ${leadId},
                ${c.accountId}, 'farm', ${tierId('retail')}, '08', 'intra', 'confirmed', now(), ${owner.id},
                ${amount}, 0, 0, 0, 0, 0, ${amount}, ${owner.id})`;
      await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                 due_rule, state, due_on, created_by)
        values (${newId()}, ${E}, ${orderId}, 1, 'advance', 'Advance', ${amount}, 'on_confirmation',
                'due', ${daysAgo(5)}, ${owner.id})`;
    }),
  );
  leadOrders.push(orderId);
  return orderId;
}

/** The orders made above name no quote that exists, so none is left behind. */
const leadOrders: string[] = [];
async function removeLeadOrders(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from payment_milestones where sales_order_id = any (${leadOrders})`;
      await tx`delete from sales_orders where id = any (${leadOrders})`;
    }),
  );
}

const list = (who: Principal, input: Partial<ListPaymentsDueInput> = {}) =>
  asPrincipal(who, (ctx) => listPaymentsDue(ctx, { entityId: E, view: 'all', ...input }, AT));

/** Every page of a list, each asked with the cursor of the last. */
async function pages(
  who: Principal,
  input: Partial<ListPaymentsDueInput>,
): Promise<{ first: PaymentsDuePageDto; items: PaymentsDuePageDto['items'] }> {
  const first = await list(who, input);
  const items = [...first.items];
  let cursor = first.nextCursor;
  while (cursor !== null) {
    const next = await list(who, { ...input, cursor });
    // The counts and the sums are the whole list's on every page.
    expect({ totals: next.totals, late: next.late, views: next.views }).toEqual({
      totals: first.totals,
      late: first.late,
      views: first.views,
    });
    items.push(...next.items);
    cursor = next.nextCursor;
  }
  return { first, items };
}

/** The tab's count and sum are exactly the rows it lists, each customer once. */
async function expectCounted(who: Principal, view: PaymentsDueView, input: object): Promise<void> {
  const { first, items } = await pages(who, { ...input, view, limit: 3 });
  expect({ view, input, customers: items.length }).toEqual({
    view,
    input,
    customers: first.views[view].customers,
  });
  expect(sum(items.map((r) => r.owed))).toBe(toPaise(first.views[view].owed));
  expect(new Set(items.map((r) => r.accountId)).size).toBe(items.length);
}

const ids = (items: PaymentsDuePageDto['items']) => items.map((r) => r.accountId);

let oldest: Customer;
let part: Customer;
let today: Customer;
let dealer: Customer;
let tied: Customer[];

beforeAll(async () => {
  teamId = await createTestTeam(E, 'payments due team');
  const otherTeam = await createTestTeam(E, 'payments due other team');
  lead = await createTestPrincipal('sales_team_lead', [E], { teamId });
  converter = await createTestPrincipal('tele_caller_lc', [E], { teamId });
  colleague = await createTestPrincipal('tele_caller_lc', [E], { teamId });
  outsider = await createTestPrincipal('tele_caller_lc', [E], { teamId: otherTeam });
  exec = await createTestPrincipal('executive');
  gm = await createTestPrincipal('general_manager', [E]);
  accounts = await createTestPrincipal('accounts', [E]);
  accountsOther = await createTestPrincipal('accounts', [OTHER]);

  // The converter's customers: 100 days late on one order and 10 on another; part paid and 31 days
  // late; due today; and a dealer 5 days late.
  oldest = await customer(converter, { name: `Oldest ${RUN}` });
  await owes(oldest, converter, { days: 100, amount: '1000.50' });
  await owes(oldest, converter, { days: 10, amount: '200.00' });
  part = await customer(converter, { name: `Part ${RUN}` });
  await owes(part, converter, { days: 31, amount: '9000.00', paid: '1000.00' });
  await owes(part, converter, { days: 300, amount: '70000.00', state: 'paid' });
  await owes(part, converter, { days: 0, amount: '50.00', state: 'pending' });
  today = await customer(converter, { name: `Today ${RUN}` });
  await owes(today, converter, { days: 0, amount: '300.00' });
  dealer = await customer(converter, { name: `Dealer ${RUN}`, dealer: true });
  await owes(dealer, converter, { days: 5, amount: '400.00' });
  // Four who owe the same since the same day, so a page ends inside the tie in either order.
  tied = [];
  for (let i = 0; i < 4; i += 1) {
    const c = await customer(converter, { name: `Tied ${RUN} ${String(i)}` });
    await owes(c, converter, { days: 45, amount: '150.00' });
    tied.push(c);
  }
}, 60_000);
afterAll(async () => {
  await removeLeadOrders();
  await closeDb();
});

describe('listPaymentsDue', () => {
  it('lists who owes, how late their oldest payment is, and the order when it is one', async () => {
    const { items } = await pages(converter, {});
    const rowOf = (c: Customer) => items.find((r) => r.accountId === c.accountId);
    expect(items).toHaveLength(8);
    expect(rowOf(oldest)).toMatchObject({
      name: oldest.name,
      type: 'farm',
      village: VILLAGE,
      dealer: false,
      owed: '1200.50',
      oldestDueOn: daysAgo(100),
      daysLate: 100,
      orders: 2,
      order: null,
      lastReminderOn: null,
    });
    // What is paid or not yet due counts nothing.
    expect(rowOf(part)).toMatchObject({ owed: '8000.00', daysLate: 31, orders: 1 });
    expect(rowOf(part)?.order?.soNo).toMatch(/^FN3\/SO\//);
    expect(rowOf(today)).toMatchObject({ owed: '300.00', daysLate: 0 });
    expect(rowOf(dealer)).toMatchObject({ dealer: true, type: 'dealer' });
  });

  it('totals everything the viewer reads by age, as the ageing view does, whatever the search', async () => {
    const mine = await list(converter);
    expect(mine.totals).toEqual({
      first: '900.00',
      second: '8600.00',
      third: '0.00',
      beyond: '1000.50',
      total: '10500.50',
    });
    // Due before today only: today's 300 is not late.
    expect(mine.late).toEqual({ customers: 7, owed: '10200.50' });
    for (const who of [converter, lead, accounts, exec]) {
      const ageing = await asPrincipal(who, (ctx) => readAgeing(ctx, { entityId: E }, AT));
      const found = await list(who, { q: part.name, kind: 'dealer' });
      expect(found.totals).toEqual(ageing.totals);
    }
  });

  it('counts each tab as the rows it lists, page after page, with a search and without', async () => {
    const mine = await list(converter);
    expect(mine.views).toEqual({
      long_late: { customers: 6, owed: '9800.50' },
      newly_late: { customers: 1, owed: '400.00' },
      all: { customers: 8, owed: '10500.50' },
    });
    for (const view of PAYMENTS_DUE_VIEWS) {
      for (const input of [
        {},
        { sort: 'largest' as const },
        { kind: 'dealer' as const },
        { kind: 'customer' as const },
        { q: `Tied ${RUN}` },
        { q: VILLAGE, sort: 'largest' as const },
        { q: 'nobody has this name' },
      ]) {
        await expectCounted(converter, view, input);
      }
    }
    // A company-wide reader too, over whatever else the company holds.
    for (const view of PAYMENTS_DUE_VIEWS) await expectCounted(accounts, view, { q: RUN });
  });

  it('puts the oldest payment first, or the largest sum, each customer once across a tie', async () => {
    const byAge = (await pages(converter, { limit: 3 })).items;
    expect(ids(byAge)[0]).toBe(oldest.accountId);
    expect(ids(byAge).slice(1, 5)).toEqual(tied.map((t) => t.accountId).sort());
    expect(byAge.map((r) => r.oldestDueOn)).toEqual(byAge.map((r) => r.oldestDueOn).sort());
    const bySum = (await pages(converter, { limit: 3, sort: 'largest' })).items;
    expect(ids(bySum).slice(0, 2)).toEqual([part.accountId, oldest.accountId]);
    expect(ids(bySum).slice(-4)).toEqual(tied.map((t) => t.accountId).sort());
  });

  it('finds a customer by name, contact, village, the last digits of a phone or an order', async () => {
    const order = await owes(await customer(converter, { village: `Else ${RUN}` }), converter, {
      days: 2,
      amount: '10.00',
    });
    const [so] = await asMigrator(
      (m) => m<{ so_no: string; account_id: string }[]>`
        select so_no, account_id from sales_orders where id = ${order.orderId}`,
    );
    const found = async (q: string) => ids((await list(converter, { q })).items);
    expect(await found(`oldest ${RUN}`)).toEqual([oldest.accountId]);
    expect(await found(`contact part ${RUN}`)).toEqual([part.accountId]);
    expect(await found(`else ${RUN}`)).toEqual([so?.account_id]);
    expect(await found(oldest.e164.slice(-7))).toEqual([oldest.accountId]);
    expect(await found((so?.so_no ?? '').toLowerCase())).toEqual([so?.account_id]);
    // What a person types is text, never a pattern.
    expect(await found('%%%')).toEqual([]);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`delete from payment_milestones where id = ${order.milestoneId}`;
      }),
    );
  });

  it('says when each was last reminded of what they still owe', async () => {
    const c = await customer(converter);
    const [paid, open] = [
      await owes(c, converter, { days: 20, amount: '10.00', state: 'paid' }),
      await owes(c, converter, { days: 15, amount: '20.00' }),
    ];
    await remind(c, paid, 2);
    expect((await list(converter, { q: c.name })).items[0]?.lastReminderOn).toBeNull();
    await remind(c, open, 15, 0);
    await remind(c, open, 12, 3);
    expect((await list(converter, { q: c.name })).items[0]?.lastReminderOn).toBe(daysAgo(12));
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`delete from payment_reminders where account_id = ${c.accountId}`;
        await tx`delete from payment_milestones where id = ${open.milestoneId}`;
      }),
    );
  });

  it('shows a Lead Converter their own, a Sales Lead their team’s and nobody another company’s', async () => {
    const theirs = await customer(outsider);
    await owes(theirs, outsider, { days: 40, amount: '77.00' });
    const q = RUN;
    const seen = async (who: Principal) => new Set(ids((await pages(who, { q })).items));
    expect((await seen(converter)).has(oldest.accountId)).toBe(true);
    expect((await seen(converter)).has(theirs.accountId)).toBe(false);
    expect([...(await seen(colleague))]).toEqual([]);
    expect((await seen(lead)).has(oldest.accountId)).toBe(true);
    expect((await seen(lead)).has(theirs.accountId)).toBe(false);
    for (const who of [gm, accounts, exec]) {
      expect((await seen(who)).has(theirs.accountId)).toBe(true);
    }
    expect((await list(outsider)).totals.total).toBe('77.00');
    await expect(list(accountsOther)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(list(accounts, { entityId: OTHER })).rejects.toMatchObject({ code: 'forbidden' });
    const shop = await createTestPrincipal('store_manager', [E]);
    await expect(list(shop)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('refuses a cursor of the other order', async () => {
    const { nextCursor } = await list(converter, { limit: 1 });
    await expect(
      list(converter, { limit: 1, sort: 'largest', cursor: nextCursor ?? '' }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
  });
});

/** A reminder sent `ago` days before today, for the step `daysAfterDue`. */
async function remind(
  c: Customer,
  due: { orderId: string; milestoneId: string },
  ago: number,
  daysAfterDue = 0,
): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into payment_reminders (id, entity_id, payment_milestone_id, sales_order_id,
                 account_id, days_after_due, reminded_on, amount_due, with_upi, thread_id, message_id,
                 created_by)
        values (${newId()}, ${E}, ${due.milestoneId}, ${due.orderId}, ${c.accountId}, ${daysAfterDue},
                ${daysAgo(ago)}, 20, false, ${newId()}, ${newId()}, ${converter.id})`;
    }),
  );
}

describe('readCustomerDues', () => {
  const read = (who: Principal, accountId: string, entityId = E) =>
    asPrincipal(who, (ctx) => readCustomerDues(ctx, { entityId, accountId }, AT));

  it('lists the orders with something owed, the oldest payment first, and adds up to the row', async () => {
    const dues = await read(converter, oldest.accountId);
    expect(dues).toMatchObject({
      entityId: E,
      name: oldest.name,
      village: VILLAGE,
      asOf: TODAY,
      owed: '1200.50',
      oldestDueOn: daysAgo(100),
      daysLate: 100,
      reminders: [],
      remindersOver: true,
    });
    expect(dues.orders.map((o) => [o.owed, o.payments.map((p) => p.daysLate)])).toEqual([
      ['1000.50', [100]],
      ['200.00', [10]],
    ]);
    expect(dues.orders[0]?.soldByName).not.toBeNull();
    const [row] = (await list(converter, { q: oldest.name })).items;
    expect(dues.owed).toBe(row?.owed);
    // Part paid: what is left of it, beside the whole payment.
    const partly = await read(converter, part.accountId);
    expect(partly.orders.flatMap((o) => o.payments)).toMatchObject([
      { amount: '9000.00', owed: '8000.00', label: 'Advance' },
    ]);
  });

  it('lists the reminders of what is still owed, newest first, and says when none will follow', async () => {
    const c = await customer(converter);
    const due = await owes(c, converter, { days: 5, amount: '20.00' });
    await remind(c, due, 5, 0);
    await remind(c, due, 2, 3);
    const dues = await read(converter, c.accountId);
    expect(dues.reminders).toMatchObject([
      { remindedOn: daysAgo(2), daysAfterDue: 3, amountDue: '20.00', label: 'Advance' },
      { remindedOn: daysAgo(5), daysAfterDue: 0 },
    ]);
    expect(dues.reminderDays.length).toBeGreaterThan(0);
    expect(dues.remindersOver).toBe(5 > Math.max(...dues.reminderDays));
  });

  it('keeps the page of a customer who has paid everything, owing nothing', async () => {
    const c = await customer(converter);
    await owes(c, converter, { days: 5, amount: '20.00', state: 'paid' });
    expect(await read(converter, c.accountId)).toMatchObject({
      name: c.name,
      owed: '0.00',
      oldestDueOn: null,
      orders: [],
      remindersOver: false,
    });
  });

  it('holds a Lead Converter’s own orders alone; a colleague’s customer is not there', async () => {
    // One customer, the converter's by relationship, with an order from a colleague's lead.
    const shared = await customer(converter);
    const own = await owes(shared, converter, { days: 12, amount: '500.00' });
    const other = await owesOnLead(shared, colleague, '900.00');
    const orders = async (who: Principal) =>
      (await read(who, shared.accountId)).orders.map((o) => o.id);
    expect(await orders(converter)).toEqual([own.orderId]);
    expect((await read(converter, shared.accountId)).owed).toBe('500.00');
    expect(await orders(colleague)).toEqual([other]);
    expect(await orders(lead)).toEqual([own.orderId, other]);
    expect((await read(accounts, shared.accountId)).owed).toBe('1400.00');
    for (const who of [colleague, outsider]) {
      await expect(read(who, oldest.accountId)).rejects.toMatchObject({
        code: 'not_found',
        details: { reason: 'account_missing' },
      });
    }
    await expect(read(accounts, newId())).rejects.toMatchObject({ code: 'not_found' });
  });

  it('is refused in another company and without finance.read', async () => {
    await expect(read(accountsOther, oldest.accountId)).rejects.toMatchObject({
      code: 'forbidden',
    });
    // The same customer asked of a company they owe nothing.
    await expect(read(exec, oldest.accountId, OTHER)).rejects.toMatchObject({ code: 'not_found' });
    const shop = await createTestPrincipal('store_manager', [E]);
    await expect(read(shop, oldest.accountId)).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('readCustomerReach', () => {
  const reach = (who: Principal, accountIds: string[], entityId = E) =>
    asPrincipal(who, (ctx) => readCustomerReach(ctx, { entityId, accountIds }));

  it('answers the owner contact’s main number and the newest chat, in the order asked', async () => {
    const { channelId } = await whatsappChannel(E);
    const chats = [newId(), newId()];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        for (const [i, id] of chats.entries()) {
          await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id,
                     last_inbound_at, created_by)
            values (${id}, ${E}, ${channelId}, ${`91${testPhone()}`}, ${oldest.accountId},
                    now() - make_interval(days => ${2 - i}::int), ${converter.id})`;
        }
      }),
    );
    expect(await reach(converter, [part.accountId, oldest.accountId])).toEqual([
      {
        accountId: part.accountId,
        phone: { e164: part.e164, contactName: `Contact ${part.name}` },
        noCall: null,
        threadId: null,
      },
      {
        accountId: oldest.accountId,
        phone: { e164: oldest.e164, contactName: `Contact ${oldest.name}` },
        noCall: null,
        threadId: chats[1],
      },
    ]);
    // Accounts read the number and answer no chats.
    expect(await reach(accounts, [oldest.accountId])).toMatchObject([
      { phone: { e164: oldest.e164 }, threadId: null },
    ]);
  });

  it('offers no number on the do-not-disturb list, nor any of a customer who withdrew consent', async () => {
    const dnd = await customer(converter, { dnd: true });
    const out = await customer(converter);
    await asMigrator(
      (
        m,
      ) => m`insert into consents (id, contact_id, channel, purpose, source, text_version, given_at,
                                     withdrawn_at, created_by)
        values (${newId()}, ${out.contactId}, 'call', 'service', 'verbal', 'pd-test',
                now() - interval '2 days', now() - interval '1 day', ${converter.id})`,
    );
    for (const c of [dnd, out]) {
      expect(await reach(converter, [c.accountId])).toMatchObject([
        { phone: null, noCall: 'do_not_call' },
      ]);
    }
    // With no number kept at all, that is why.
    const none = await customer(converter);
    await asMigrator((m) => m`delete from contact_phones where contact_id = ${none.contactId}`);
    expect(await reach(converter, [none.accountId])).toMatchObject([
      { phone: null, noCall: 'no_number' },
    ]);
  });

  it('answers with nothing to press for a customer the caller does not read', async () => {
    const nothing = { accountId: oldest.accountId, phone: null, noCall: null, threadId: null };
    expect(await reach(outsider, [oldest.accountId])).toEqual([nothing]);
    expect(await reach(exec, [oldest.accountId], OTHER)).toEqual([nothing]);
    await expect(reach(accountsOther, [oldest.accountId])).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(
      reach(principalFor('agent:orchestrator', [E]), [oldest.accountId]),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});
