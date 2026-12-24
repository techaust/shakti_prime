import {
  AGEING_ROWS_MAX,
  DUE_REMINDERS_PAGE,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type AgeingDto,
  type DueReminderDto,
  type PaymentReminderDto,
  type PaymentReminderSent,
  type Principal,
} from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  dueMilestone,
  onFormerNumber,
  paymentDueTemplate,
  principalFor,
  reminderCustomer,
  secondChat,
  tierId,
  type ReminderCustomer,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { failureOf, runCommand } from '../../src/command/run-command';
import { exportAgeing } from '../../src/commands/finance/ageing-export';
import { sendPaymentReminder } from '../../src/commands/finance/reminders';
import { readAgeing } from '../../src/queries/finance/ageing';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { listOrderReminders, readDueReminders } from '../../src/queries/finance/reminders';

// FN3 collections (docs/03-roadmap-appendix/phase5.md §7.2, §13, PRD FIN-04): a payment reminder
// once per step (on the due date, after 3 and after 7 days), never twice a day to one customer or
// on a run again, never for a milestone a loan holds, inside the WhatsApp rules (an approved
// template, the chat, the opt-out, the consent), with the company's UPI link when its template
// carries the QR code. Nothing here records a payment. Company 3 holds this file's rows; every
// amount, date and UPI id is a synthetic test value, never a client figure. Days are in 2098 so
// no real day's reminder meets them.

const E = 3;
const DAY = '2098-05-04';
const TEST_UPI = 'fn3.collections@okaxis';

let exec: Principal;
let accounts: Principal;
let lc: Principal;
let upiBefore: string | null = null;
let brandName = '';

const workers = (entityIds: number[] = [E]): Principal => ({
  ...principalFor('system:workers', entityIds),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
  kind: 'system',
});

/** `day` plus `n` days, as a calendar date. */
function plus(day: string, n: number): string {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + n);
  return at.toISOString().slice(0, 10);
}

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;
}

async function failure(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
): Promise<{ code?: string | undefined; reason?: unknown; stage?: string | undefined }> {
  const error: unknown = await run(principal, command, input).then(
    () => undefined,
    (e: unknown) => e,
  );
  const e = error as { code?: string; details?: { reason?: unknown } } | undefined;
  return { code: e?.code, reason: e?.details?.reason, stage: failureOf(error)?.stage };
}

const VALUES = ['FN3/SO/0001', 'Advance', '₹25,000.00', '04-05-2098'];

const send = (milestoneId: string, remindedOn: string, who: Principal = workers()) =>
  run<PaymentReminderSent>(who, sendPaymentReminder, {
    entityId: E,
    milestoneId,
    remindedOn,
    values: VALUES,
  });

/** The day's whole due list, page by page: what earlier runs left due stands before this run's. */
async function due(today: string): Promise<DueReminderDto[]> {
  const all: DueReminderDto[] = [];
  for (;;) {
    const afterId = all.at(-1)?.milestoneId ?? null;
    const page = await asPrincipal(workers(), (context) =>
      readDueReminders(context, { entityId: E, today, afterId }),
    );
    all.push(...page);
    if (page.length < DUE_REMINDERS_PAGE) return all;
  }
}

async function remindersOf(
  milestoneId: string,
): Promise<
  { days_after_due: number; reminded_on: string; with_upi: boolean; amount_due: string }[]
> {
  return asMigrator(
    (m) => m<
      { days_after_due: number; reminded_on: string; with_upi: boolean; amount_due: string }[]
    >`
      select days_after_due, reminded_on::text, with_upi, amount_due::text
        from payment_reminders where payment_milestone_id = ${milestoneId}
       order by reminded_on`,
  );
}

async function messagesOn(
  threadId: string,
): Promise<{ template_params: unknown; status: string }[]> {
  return asMigrator(
    (m) => m<{ template_params: unknown; status: string }[]>`
      select template_params, status from whatsapp_messages
       where thread_id = ${threadId} and direction = 'outbound' order by created_at`,
  );
}

async function eventsOn(threadId: string): Promise<{ type: string; payload: unknown }[]> {
  const rows = await asOutboxPublisher(
    (p) => p<{ type: string; payload_json: unknown }[]>`
      select type, payload_json from outbox_events where aggregate_id = ${threadId}
       order by created_at`,
  );
  return rows.map((r) => ({ type: r.type, payload: r.payload_json }));
}

async function setUpi(upi: string | null): Promise<void> {
  await asMigrator((m) => m`update entities set upi_id = ${upi} where id = ${E}`);
}

/** A customer ready for WhatsApp with one milestone due on `dueOn`. */
async function customerWithDue(
  dueOn: string,
  options: Partial<Parameters<typeof dueMilestone>[1]> = {},
  customerOptions: Parameters<typeof reminderCustomer>[1] = {},
): Promise<{ customer: ReminderCustomer; orderId: string; milestoneId: string }> {
  const customer = await reminderCustomer(E, customerOptions);
  const made = await dueMilestone(customer, { dueOn, ...options });
  return { customer, ...made };
}

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  accounts = await createTestPrincipal('accounts', [E]);
  lc = await createTestPrincipal('tele_caller_lc', [E]);
  const [row] = await asMigrator(
    (m) => m<{ upi_id: string | null; brand_name: string }[]>`
      select upi_id, brand_name from entities where id = ${E}`,
  );
  upiBefore = row?.upi_id ?? null;
  brandName = row?.brand_name ?? '';
  await setUpi(TEST_UPI);
  await paymentDueTemplate(E, exec, { withQr: true });
});

afterAll(async () => {
  await setUpi(upiBefore);
  await asMigrator(
    (m) => m`update whatsapp_milestones set is_active = false
                              where entity_id = ${E} and milestone = 'payment_due'`,
  );
  await closeDb();
});

describe('finance.reminder.send: who may run it', () => {
  it('refuses every person, the Executive and Accounts included, at the guard', async () => {
    const { milestoneId } = await customerWithDue(DAY);
    for (const who of [exec, accounts, lc]) {
      expect(
        await failure(who, sendPaymentReminder, {
          entityId: E,
          milestoneId,
          remindedOn: DAY,
          values: VALUES,
        }),
      ).toMatchObject({ code: 'forbidden', stage: 'guard' });
    }
    expect(await remindersOf(milestoneId)).toEqual([]);
  });

  it('refuses a company outside the request and a milestone of another company', async () => {
    const { milestoneId } = await customerWithDue(DAY);
    expect(
      await failure(workers([1]), sendPaymentReminder, {
        entityId: E,
        milestoneId,
        remindedOn: DAY,
        values: VALUES,
      }),
    ).toMatchObject({ code: 'forbidden' });
    expect(
      await failure(workers([1]), sendPaymentReminder, {
        entityId: 1,
        milestoneId,
        remindedOn: DAY,
        values: VALUES,
      }),
    ).toMatchObject({ code: 'forbidden' });
    expect(await remindersOf(milestoneId)).toEqual([]);
  });

  it('answers the due list to the platform alone', async () => {
    await expect(
      asPrincipal(exec, (context) => readDueReminders(context, { entityId: E, today: DAY })),
    ).rejects.toThrow();
  });
});

describe('finance.reminder.send: once a step, never twice a day (FIN-04)', () => {
  it('queues the reminder on the due date with the UPI link last, and nothing on a run again', async () => {
    const { customer, orderId, milestoneId } = await customerWithDue(DAY, { amount: '25000.00' });
    expect((await due(DAY)).map((d: DueReminderDto) => d.milestoneId)).toContain(milestoneId);
    const sent = await send(milestoneId, DAY);
    expect(sent).toMatchObject({ outcome: 'queued', threadId: customer.threadId, daysAfterDue: 0 });
    const link = `upi://pay?pa=${TEST_UPI}&pn=${encodeURIComponent(brandName)}&am=25000.00&tn=${encodeURIComponent(`FN3/SO/2098-99/${orderId.slice(-8)}`)}`;
    expect(await messagesOn(customer.threadId)).toEqual([
      { template_params: [...VALUES, link], status: 'queued' },
    ]);
    expect(await eventsOn(customer.threadId)).toMatchObject([
      {
        type: 'messaging.message.requested',
        payload: { messageId: sent.messageId, threadId: customer.threadId, kind: 'template' },
      },
    ]);
    expect(await remindersOf(milestoneId)).toEqual([
      { days_after_due: 0, reminded_on: DAY, with_upi: true, amount_due: '25000.00' },
    ]);
    // A run again the same day, or the next, finds the step done.
    expect((await send(milestoneId, DAY)).outcome).toBe('already');
    expect((await send(milestoneId, plus(DAY, 1))).outcome).toBe('already');
    expect((await due(DAY)).map((d) => d.milestoneId)).not.toContain(milestoneId);
    expect(await messagesOn(customer.threadId)).toHaveLength(1);
    // A reminder only invites payment: the milestone is as it was.
    const [row] = await asMigrator(
      (m) => m<{ state: string; paid: string }[]>`
        select state, paid_amount::text as paid from payment_milestones where id = ${milestoneId}`,
    );
    expect(row).toEqual({ state: 'due', paid: '0.00' });
  });

  it('reminds again after 3 and after 7 days, each once', async () => {
    const { customer, milestoneId } = await customerWithDue(DAY);
    const outcomes: string[] = [];
    for (let n = 0; n <= 9; n += 1) outcomes.push((await send(milestoneId, plus(DAY, n))).outcome);
    expect(outcomes).toEqual([
      'queued',
      'already',
      'already',
      'queued',
      'already',
      'already',
      'already',
      'queued',
      'already',
      'already',
    ]);
    expect((await remindersOf(milestoneId)).map((r) => [r.days_after_due, r.reminded_on])).toEqual([
      [0, DAY],
      [3, plus(DAY, 3)],
      [7, plus(DAY, 7)],
    ]);
    expect(await messagesOn(customer.threadId)).toHaveLength(3);
  });

  it('sends a late milestone only its latest step, once', async () => {
    const { milestoneId } = await customerWithDue(plus(DAY, -20));
    expect((await due(DAY)).find((d) => d.milestoneId === milestoneId)?.daysAfterDue).toBe(7);
    expect(await send(milestoneId, DAY)).toMatchObject({ outcome: 'queued', daysAfterDue: 7 });
    expect((await send(milestoneId, plus(DAY, 5))).outcome).toBe('already');
  });

  it('reminds a customer once a day, whatever else of theirs is due', async () => {
    const { customer, milestoneId } = await customerWithDue(DAY);
    const second = await dueMilestone(customer, { dueOn: DAY });
    expect((await send(milestoneId, DAY)).outcome).toBe('queued');
    expect((await due(DAY)).map((d) => d.milestoneId)).not.toContain(second.milestoneId);
    expect((await send(second.milestoneId, DAY)).outcome).toBe('customer_today');
    // The next day the second one's own due-date step goes.
    expect(await send(second.milestoneId, plus(DAY, 1))).toMatchObject({
      outcome: 'queued',
      daysAfterDue: 0,
    });
    expect(await messagesOn(customer.threadId)).toHaveLength(2);
  });

  it('queues one reminder when two runs reach the same milestone at once', async () => {
    const { customer, milestoneId } = await customerWithDue(DAY);
    const outcomes = await Promise.all([send(milestoneId, DAY), send(milestoneId, DAY)]);
    expect(outcomes.map((o) => o.outcome).sort()).toEqual(['already', 'queued']);
    expect(await messagesOn(customer.threadId)).toHaveLength(1);
  });

  it('reminds what is still to pay of a part-paid milestone', async () => {
    const { customer, milestoneId } = await customerWithDue(DAY, {
      amount: '25000.00',
      paid: '10000.00',
    });
    expect((await send(milestoneId, DAY)).outcome).toBe('queued');
    expect((await remindersOf(milestoneId))[0]?.amount_due).toBe('15000.00');
    const [message] = await messagesOn(customer.threadId);
    expect(String((message?.template_params as string[])[4])).toContain('&am=15000.00&');
  });
});

describe('finance.reminder.send: what is not reminded', () => {
  it('leaves alone a paid milestone, one not yet due and a cancelled order’s', async () => {
    const paid = await customerWithDue(DAY, { state: 'paid' });
    const later = await customerWithDue(plus(DAY, 2));
    const cancelled = await customerWithDue(DAY, { orderState: 'cancelled' });
    const listed = (await due(DAY)).map((d) => d.milestoneId);
    for (const made of [paid, later, cancelled]) {
      expect(listed).not.toContain(made.milestoneId);
      expect((await send(made.milestoneId, DAY)).outcome).toBe('not_due');
      expect(await remindersOf(made.milestoneId)).toEqual([]);
    }
  });

  it('never reminds a payment with nothing left to pay, as a fixed amount can plan one (H1)', async () => {
    // A ₹500 booking on a ₹500 order leaves a balance of nothing, due like any other step.
    const { customer, milestoneId } = await customerWithDue(DAY, { amount: '0.00' });
    expect((await due(DAY)).map((d) => d.milestoneId)).not.toContain(milestoneId);
    expect((await send(milestoneId, DAY)).outcome).toBe('not_due');
    expect(await remindersOf(milestoneId)).toEqual([]);
    expect(await messagesOn(customer.threadId)).toEqual([]);
  });

  it('holds a milestone whose loan has not reached its gate, and reminds it once it has', async () => {
    const { customer, orderId, milestoneId } = await customerWithDue(DAY, {
      loanGate: 'sanctioned',
    });
    const lender = newId();
    const loan = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into lenders (id, entity_id, name, created_by)
          values (${lender}, ${E}, ${`fn3 lender ${lender.slice(-8)}`}, ${exec.id})`;
        await tx`insert into customer_loans (id, entity_id, account_id, sales_order_id, lender_id, amount, created_by)
          values (${loan}, ${E}, ${customer.accountId}, ${orderId}, ${lender}, 25000.00, ${exec.id})`;
      }),
    );
    expect((await due(DAY)).map((d) => d.milestoneId)).not.toContain(milestoneId);
    expect((await send(milestoneId, DAY)).outcome).toBe('loan_held');
    expect(await remindersOf(milestoneId)).toEqual([]);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update customer_loans set state = 'sanctioned', sanctioned_amount = 25000.00,
                   sanctioned_at = now() where id = ${loan}`;
      }),
    );
    expect((await send(milestoneId, DAY)).outcome).toBe('queued');
  });

  it('keeps the WhatsApp rules: no chat, an opted-out number, no consent', async () => {
    const optedOut = await customerWithDue(DAY, {}, { optedOut: true });
    expect((await send(optedOut.milestoneId, DAY)).outcome).toBe('opted_out');
    const noConsent = await customerWithDue(DAY, {}, { consent: false });
    expect((await send(noConsent.milestoneId, DAY)).outcome).toBe('no_consent');
    const noChat = await customerWithDue(DAY);
    await asMigrator(
      (m) => m`update whatsapp_threads set wa_id = null where id = ${noChat.customer.threadId}`,
    );
    expect((await send(noChat.milestoneId, DAY)).outcome).toBe('no_chat');
    for (const made of [optedOut, noConsent, noChat]) {
      expect(await remindersOf(made.milestoneId)).toEqual([]);
      expect(await messagesOn(made.customer.threadId)).toEqual([]);
    }
  });

  it('goes on the chat whose number is in use, by the same rules there, and on none without one', async () => {
    // The customer wrote last on a number the company has put out of use since.
    const alone = await customerWithDue(DAY);
    await onFormerNumber(alone.customer.threadId);
    expect(await send(alone.milestoneId, DAY)).toMatchObject({
      outcome: 'no_chat',
      messageId: null,
    });
    expect(await remindersOf(alone.milestoneId)).toEqual([]);
    const RULES = [
      [{ from: 'same', daysAgo: 9 }, 'queued'],
      [{ from: 'relative', daysAgo: 9 }, 'queued'],
      // Whoever holds that chat decides, never the consent or the silence of the other one's.
      [{ from: 'relative', daysAgo: 9, consent: false }, 'no_consent'],
      [{ from: 'relative', daysAgo: 9, optedOut: true }, 'opted_out'],
    ] as const;
    for (const [options, outcome] of RULES) {
      const made = await customerWithDue(DAY);
      await onFormerNumber(made.customer.threadId);
      const now = await secondChat(made.customer, options);
      expect((await send(made.milestoneId, DAY)).outcome).toBe(outcome);
      expect(await messagesOn(now.threadId)).toHaveLength(outcome === 'queued' ? 1 : 0);
      expect(await messagesOn(made.customer.threadId)).toEqual([]);
    }
  });

  it('waits for the template’s approval without using the day, then sends', async () => {
    const { customer, milestoneId } = await customerWithDue(DAY);
    const pending = await paymentDueTemplate(E, exec, { withQr: true, status: 'pending' });
    try {
      expect((await send(milestoneId, DAY)).outcome).toBe('template_waiting');
      expect(await remindersOf(milestoneId)).toEqual([]);
      await asMigrator(
        (m) => m`update whatsapp_templates set status = 'approved' where id = ${pending}`,
      );
      expect((await send(milestoneId, DAY)).outcome).toBe('queued');
      expect(await messagesOn(customer.threadId)).toHaveLength(1);
    } finally {
      await paymentDueTemplate(E, exec, { withQr: true });
    }
  });

  it('sends nothing while the company has no active payment template', async () => {
    const { milestoneId } = await customerWithDue(DAY);
    await asMigrator(
      (m) => m`update whatsapp_milestones set is_active = false
                                where entity_id = ${E} and milestone = 'payment_due'`,
    );
    try {
      expect((await send(milestoneId, DAY)).outcome).toBe('not_mapped');
    } finally {
      await paymentDueTemplate(E, exec, { withQr: true });
    }
  });
});

describe('finance.reminder.send: a company with no UPI id', () => {
  it('sends a plain template without the link, and holds a QR template back', async () => {
    await setUpi(null);
    try {
      const qr = await customerWithDue(DAY);
      expect((await send(qr.milestoneId, DAY)).outcome).toBe('no_upi');
      await paymentDueTemplate(E, exec, { withQr: false });
      const plain = await customerWithDue(DAY);
      expect((await send(plain.milestoneId, DAY)).outcome).toBe('queued');
      expect(await messagesOn(plain.customer.threadId)).toEqual([
        { template_params: VALUES, status: 'queued' },
      ]);
      expect((await remindersOf(plain.milestoneId))[0]?.with_upi).toBe(false);
    } finally {
      await setUpi(TEST_UPI);
      await paymentDueTemplate(E, exec, { withQr: true });
    }
  });
});

describe('listOrderReminders (the order page)', () => {
  it('shows an order’s reminders to whoever reads its payments, and to no one else', async () => {
    const { customer, orderId, milestoneId } = await customerWithDue(DAY);
    await send(milestoneId, DAY);
    await send(milestoneId, plus(DAY, 3));
    const read = (who: Principal) =>
      asPrincipal(who, (context) => listOrderReminders(context, { entityId: E, orderId }));
    const expected: Partial<PaymentReminderDto>[] = [
      { milestoneId, remindedOn: plus(DAY, 3), daysAfterDue: 3, withUpi: true },
      { milestoneId, remindedOn: DAY, daysAfterDue: 0, withUpi: true },
    ];
    for (const who of [exec, accounts, customer.owner]) {
      expect(await read(who)).toMatchObject(expected);
    }
    expect(await read(lc)).toEqual([]);
    await expect(read(await createTestPrincipal('store_manager', [E]))).rejects.toThrow(
      /finance.read/,
    );
  });
});

// --- The ageing view and its export (§7.2) ------------------------------------------------------

/** A clock in 2098, so the ageing counts days from a day only this file's milestones fall near. */
const AGEING_AT = new Date('2098-09-01T06:00:00Z');
const AGEING_DAY = '2098-09-01';

/** A customer (or a dealer) of company 3 whose relationship `owner` holds, with no chat. */
async function ageingCustomer(owner: Principal, dealer: boolean): Promise<string> {
  const accountId = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${accountId}, ${dealer ? 'dealer' : 'farm'}, ${`FN3 ageing ${accountId.slice(-6)}`}, ${owner.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${newId()}, ${accountId}, ${E}, ${owner.id}, ${owner.teamId ?? null}, ${owner.id})`;
    }),
  );
  return accountId;
}

describe('readAgeing (FIN-04: the ageing view buckets outstanding per company)', () => {
  let owner: Principal;
  let farmer: string;
  let dealer: string;

  beforeAll(async () => {
    const teamId = await createTestTeam(E, 'fn3 ageing team');
    owner = await createTestPrincipal('tele_caller_lc', [E], { teamId });
    farmer = await ageingCustomer(owner, false);
    dealer = await ageingCustomer(owner, true);
    const of = (accountId: string) => ({ entityId: E, accountId, owner });
    // The farmer: due 0, 30, 31, 61 and 120 days ago, one part paid; a paid one counts nothing.
    await dueMilestone(of(farmer), { dueOn: AGEING_DAY, amount: '1000.00' });
    await dueMilestone(of(farmer), { dueOn: plus(AGEING_DAY, -30), amount: '2000.00' });
    await dueMilestone(of(farmer), {
      dueOn: plus(AGEING_DAY, -31),
      amount: '5000.00',
      paid: '1000.00',
    });
    await dueMilestone(of(farmer), { dueOn: plus(AGEING_DAY, -61), amount: '8000.00' });
    await dueMilestone(of(farmer), { dueOn: plus(AGEING_DAY, -120), amount: '16000.00' });
    await dueMilestone(of(farmer), { dueOn: plus(AGEING_DAY, -10), state: 'paid' });
    await dueMilestone(of(dealer), { dueOn: plus(AGEING_DAY, -91), amount: '500.50' });
  });

  const read = (who: Principal, kind: 'all' | 'customer' | 'dealer' = 'all') =>
    asPrincipal(who, (context) => readAgeing(context, { entityId: E, kind }, AGEING_AT));
  const rowOf = (ageing: AgeingDto, accountId: string) =>
    ageing.rows.find((r) => r.accountId === accountId);

  it('buckets each customer’s outstanding by days past the due date', async () => {
    const ageing = await read(accounts);
    expect(ageing).toMatchObject({ entityId: E, asOf: AGEING_DAY, bucketDays: [30, 60, 90] });
    expect(rowOf(ageing, farmer)).toMatchObject({
      dealer: false,
      amounts: {
        first: '3000.00',
        second: '4000.00',
        third: '8000.00',
        beyond: '16000.00',
        total: '31000.00',
      },
    });
    expect(rowOf(ageing, dealer)).toMatchObject({
      dealer: true,
      amounts: { first: '0.00', second: '0.00', third: '0.00', beyond: '500.50', total: '500.50' },
    });
    expect(rowOf(ageing, farmer)?.name).toMatch(/^FN3 ageing /);
  });

  it('leaves out a customer whose only open payment has nothing left to pay', async () => {
    const nothing = await ageingCustomer(owner, false);
    await dueMilestone(
      { entityId: E, accountId: nothing, owner },
      { dueOn: AGEING_DAY, amount: '0.00' },
    );
    expect(rowOf(await read(accounts), nothing)).toBeUndefined();
  });

  it('shows customers or dealers alone when asked', async () => {
    const customers = await read(accounts, 'customer');
    expect(rowOf(customers, farmer)).toBeDefined();
    expect(rowOf(customers, dealer)).toBeUndefined();
    const dealers = await read(accounts, 'dealer');
    expect(rowOf(dealers, dealer)).toBeDefined();
    expect(rowOf(dealers, farmer)).toBeUndefined();
    expect(dealers.rows.every((r) => r.dealer)).toBe(true);
  });

  it('adds up every customer who owes, past the most it lists', async () => {
    // More than the one row past the limit that tells whether the list is cut, so totals taken
    // from the rows read would come up short.
    const customers = AGEING_ROWS_MAX + 3;
    const holder = await createTestPrincipal('tele_caller_lc', [E]);
    const mark = `FN3 ageing many ${holder.id}`;
    try {
      // Customer g owes g rupees and a paisa, due 0, 40, 70 or 100 days ago in turn.
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`create temporary table many on commit drop as
            select g, app.uuid_v7() as account_id, app.uuid_v7() as order_id
              from generate_series(1, ${customers}::int) g`;
          await tx`insert into accounts (id, type, name, created_by)
            select account_id, 'dealer', ${mark}, ${holder.id} from many`;
          await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
            select app.uuid_v7(), account_id, ${E}, ${holder.id}, ${holder.id} from many`;
          await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
              place_of_supply_state, supply_kind, state, confirmed_at, confirmed_by, subtotal, cgst,
              sgst, igst, tax_total, round_off, grand_total, created_by)
            select order_id, ${E}, ${mark} || g, '2098-99', account_id, 'dealer', ${tierId('dealer')}, '08',
                   'intra', 'confirmed', now(), ${holder.id}, 1, 0, 0, 0, 0, 0, 1, ${holder.id}
              from many`;
          await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label,
              amount, due_rule, due_on, state, created_by)
            select app.uuid_v7(), ${E}, order_id, 1, 'full', 'Full payment', g + 0.01,
                   'on_confirmation', ${AGEING_DAY}::date - (array[0, 40, 70, 100])[1 + g % 4], 'due',
                   ${holder.id}
              from many`;
        }),
      );
      const ageing = await read(holder);
      expect(ageing.truncated).toBe(true);
      expect(ageing.rows).toHaveLength(AGEING_ROWS_MAX);
      // Largest first, so the three who owe least are the ones left out.
      expect(ageing.rows[0]?.amounts.total).toBe(`${String(customers)}.01`);
      expect(ageing.rows.at(-1)?.amounts.total).toBe('4.01');
      const owed = (bucket: number): string => {
        let paise = 0;
        for (let g = 1; g <= customers; g += 1) if (g % 4 === bucket) paise += g * 100 + 1;
        return (paise / 100).toFixed(2);
      };
      expect(ageing.totals).toEqual({
        first: owed(0),
        second: owed(1),
        third: owed(2),
        beyond: owed(3),
        total: '503516.03',
      });
    } finally {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          const orders = tx`select id from sales_orders where so_no like ${`${mark}%`}`;
          await tx`delete from payment_milestones where sales_order_id in (${orders})`;
          await tx`delete from sales_orders where so_no like ${`${mark}%`}`;
          const own = tx`select id from accounts where name = ${mark}`;
          await tx`delete from account_entities where account_id in (${own})`;
          await tx`delete from accounts where name = ${mark}`;
        }),
      );
    }
  });

  it('is read under the viewer’s own finance.read', async () => {
    expect(rowOf(await read(owner), farmer)).toBeDefined();
    const ownersView = await read(owner);
    expect(ownersView.rows.map((r) => r.accountId).sort()).toEqual([dealer, farmer].sort());
    expect(ownersView.totals.total).toBe('31500.50');
    expect(rowOf(await read(lc), farmer)).toBeUndefined();
    // Nothing is owed to the caller's own orders: no row, and zeros in rupees and paise.
    const none = await read(lc);
    expect(none).toMatchObject({ rows: [], truncated: false });
    expect(none.totals).toEqual({
      first: '0.00',
      second: '0.00',
      third: '0.00',
      beyond: '0.00',
      total: '0.00',
    });
    await expect(read(await createTestPrincipal('store_manager', [E]))).rejects.toThrow(
      /finance.read/,
    );
    await expect(
      asPrincipal(accounts, (context) => readAgeing(context, { entityId: 1 }, AGEING_AT)),
    ).rejects.toThrow(/outside the request/);
  });
});

describe('finance.ageing.export (audited with its filters and row count)', () => {
  const exporting = (who: Principal, input: object = { entityId: E, kind: 'dealer' }) =>
    run<AgeingDto>(who, exportAgeing, input);

  it('answers the view’s rows to a holder of reports.export and records the export', async () => {
    const before = await asPrincipal(accounts, (context) =>
      readAgeing(context, { entityId: E, kind: 'dealer' }),
    );
    const answer = await exporting(accounts);
    expect(answer.rows).toEqual(before.rows);
    const [row] = await asMigrator(
      (m) => m<{ after: Record<string, unknown> }[]>`
        select after_json as after from audit_logs
         where actor_principal_id = ${accounts.id} and command = 'finance.ageing.export'
           and outcome = 'ok'
         order by created_at desc limit 1`,
    );
    expect(row?.after).toEqual({
      ageingKind: 'dealer',
      asOf: answer.asOf,
      rowCount: answer.rows.length,
    });
  });

  it('refuses a caller without reports.export, an agent, and another company', async () => {
    expect(await failure(lc, exportAgeing, { entityId: E })).toMatchObject({
      code: 'forbidden',
      stage: 'guard',
    });
    expect(await failure(accounts, exportAgeing, { entityId: 1 })).toMatchObject({
      code: 'forbidden',
    });
    const chief = principalFor('agent:chief', [E]);
    expect(await failure(chief, exportAgeing, { entityId: E })).toMatchObject({
      code: 'forbidden',
      stage: 'guard',
    });
  });
});
