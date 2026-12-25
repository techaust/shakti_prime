import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  WHATSAPP_LIVE_MILESTONES,
  type DueReminderDto,
  type Principal,
} from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  reminderCustomer,
  type ReminderCustomer,
} from '@shakti/db/testing';
import {
  cancelledVisitWords,
  upiIntentLink,
  visitMilestoneValues,
  type MilestoneSubject,
} from '@shakti/domain';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { statusAnswer } from '../src/workers/messaging/answers';
import { milestoneValues } from '../src/workers/messaging/milestones';
import { reminderValues } from '../src/workers/payment-reminders';

// A customer's chat as the server answers it to whoever reads no order's amounts: a message the
// platform sent by itself says "an amount" for each of its amounts, whatever template it is, and what
// a person wrote stays as written (docs/07-security.md §3.2). The values are made by the workers' own
// functions, so a template that gains an amount is tested here. Every amount is a test value.

const request = vi.hoisted((): { principal: Principal | undefined } => ({ principal: undefined }));

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));
vi.mock('../src/auth/current-principal', () => ({
  ACTIVE_ENTITY_COOKIE: 'entity',
  currentPrincipal: () => Promise.resolve(request.principal),
  currentPrincipalQuietly: () => Promise.resolve(request.principal),
  currentSession: () => Promise.resolve(undefined),
}));

const { listAccountThreads, listWaitingThreads, loadThread } =
  await import('../src/actions/messaging');

const E = 2;
const MONEY = ['312457.61', '51873.29'] as const;
const [TOTAL, DUE] = MONEY;
/** Each amount as it is stored, as it is written, and without its paise. */
const FIGURES = [...MONEY, '3,12,457', '51,873', '312457', '51873'];
const WROTE = 'I paid ₹77,041.00 yesterday';
const COLLEAGUE = 'Your balance is ₹66,031.00';

let customer: ReminderCustomer;
let manager: Principal;
let gm: Principal;

const subject = (over: Partial<MilestoneSubject>): MilestoneSubject => ({
  accountId: newId(),
  ref: 'QT/1/2098-99/00042',
  state: 'sent',
  threadId: null,
  alreadySent: false,
  detailRef: 'DC/1/2098-99/00007',
  grandTotal: TOTAL,
  validUntil: new Date('2099-01-31T00:00:00Z'),
  installStepId: null,
  visit: null,
  ...over,
});

/** What each milestone's template is filled in with, as its worker fills it. */
const sentValues: Record<(typeof WHATSAPP_LIVE_MILESTONES)[number], string[]> = {
  quote_sent: milestoneValues('quote_sent', subject({})),
  order_confirmed: milestoneValues('order_confirmed', subject({ ref: 'SO/1/2098-99/00043' })),
  dispatched: milestoneValues('dispatched', subject({ ref: 'SO/1/2098-99/00043' })),
  visit_booked: visitMilestoneValues({ with: 'An engineer', startsAt: new Date(0) }),
  visit_reminder: visitMilestoneValues({ with: 'An engineer', startsAt: new Date(0) }),
  visit_cancelled: [cancelledVisitWords([new Date(0)])],
  payment_due: [
    ...reminderValues({
      orderNo: 'SO/1/2098-99/00043',
      label: 'Before dispatch',
      amountDue: DUE,
      dueOn: '2099-01-15',
    } as DueReminderDto),
    upiIntentLink({ upiId: 'company@bank', payee: 'A company', amount: DUE, note: 'PI/9' }),
  ],
  installed: ['SO/1/2098-99/00043', '31-01-2099'],
  handover_kit: ['SO/1/2098-99/00043'],
};
const answer = statusAnswer([
  {
    kind: 'order',
    ref: 'SO/1/2098-99/00043',
    state: 'confirmed',
    grandTotal: TOTAL,
    validUntil: null,
    createdAt: new Date(0),
    step: null,
  },
  {
    kind: 'quote',
    ref: 'QT/1/2098-99/00042',
    state: 'sent',
    grandTotal: DUE,
    validUntil: new Date('2099-01-31T00:00:00Z'),
    createdAt: new Date(0),
    step: null,
  },
]);

beforeAll(async () => {
  customer = await reminderCustomer(E);
  // An Inventory Manager opens no chat (`whatsapp_threads_read`); one an Executive lets write to
  // customers does, and still reads no order's amounts.
  const role = await createTestPrincipal('inventory_manager', [E]);
  manager = {
    ...role,
    permissions: [...role.permissions, { key: 'messaging.send', scope: 'entity' }],
  };
  gm = await createTestPrincipal('general_manager', [E]);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`update whatsapp_threads set needs_reply = true where id = ${customer.threadId}`;
      for (const name of WHATSAPP_LIVE_MILESTONES) {
        await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, template_name,
                   template_params, status, sent_by)
          values (${newId()}, ${E}, ${customer.threadId}, 'outbound', 'template', ${name},
                  ${tx.json(sentValues[name])}, 'queued', ${SYSTEM_WORKERS_PRINCIPAL_ID})`;
      }
      await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, body_masked, status, sent_by)
        values (${newId()}, ${E}, ${customer.threadId}, 'outbound', 'text', ${answer}, 'queued', ${SYSTEM_WORKERS_PRINCIPAL_ID}),
               (${newId()}, ${E}, ${customer.threadId}, 'outbound', 'text', ${COLLEAGUE}, 'queued', ${customer.owner.id})`;
      await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, body_masked, provider_message_id)
        values (${newId()}, ${E}, ${customer.threadId}, 'inbound', 'text', ${WROTE}, ${`wamid.amounts.${newId()}`})`;
    }),
  );
}, 60_000);

afterAll(async () => {
  await closeOutboxDb();
  await closeAuthDb();
  await closeDb();
});

async function chat(who: Principal) {
  request.principal = who;
  const result = await loadThread({ entityId: E, threadId: customer.threadId, limit: 50 });
  if (!result.ok) throw new Error(result.error);
  const { messages } = result.data;
  return {
    whole: JSON.stringify(result.data),
    of: (name: string) => messages.find((m) => m.templateName === name)?.templateParams,
    bodies: messages.flatMap((m) => (m.body === null ? [] : [m.body])),
  };
}

describe('a customer’s chat, for whoever reads no order’s amounts', () => {
  it('says “an amount” for every amount of every message the platform sent', async () => {
    const seen = await chat(manager);
    expect(FIGURES.filter((figure) => seen.whole.includes(figure))).toEqual([]);
    expect(seen.of('order_confirmed')).toEqual(['SO/1/2098-99/00043', 'an amount']);
    expect(seen.of('quote_sent')).toEqual(['QT/1/2098-99/00042', 'an amount', '31-01-2099']);
    expect(seen.of('payment_due')).toEqual([
      'SO/1/2098-99/00043',
      'Before dispatch',
      'an amount',
      '15-01-2099',
      'upi://pay?pa=company@bank&pn=A%20company&tn=PI%2F9',
    ]);
    // A message with no amount in it is whole.
    for (const name of [
      'dispatched',
      'visit_booked',
      'visit_cancelled',
      'installed',
      'handover_kit',
    ] as const) {
      expect(seen.of(name), name).toEqual(sentValues[name]);
    }
    expect(seen.bodies.find((b) => b.includes('SO/1/2098-99/00043'))).toBe(
      answer.replace(/₹[\d,.]*\d/g, 'an amount'),
    );
  });

  it('keeps what the customer and a colleague wrote', async () => {
    expect((await chat(manager)).bodies).toEqual(expect.arrayContaining([WROTE, COLLEAGUE]));
  });

  it('is whole for whoever reads orders in full, and what was sent does not change', async () => {
    const seen = await chat(gm);
    for (const name of WHATSAPP_LIVE_MILESTONES) expect(seen.of(name)).toEqual(sentValues[name]);
    expect(seen.bodies).toEqual(expect.arrayContaining([answer, WROTE, COLLEAGUE]));
    const [kept] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from whatsapp_messages
        where thread_id = ${customer.threadId} and (template_params::text like '%₹%' or body_masked like '%₹%')`,
    );
    expect(kept?.n).toBe(6);
  });

  it('is named in the lists of chats without a word of its messages', async () => {
    request.principal = manager;
    const lists = [
      await listAccountThreads({ entityId: E, accountId: customer.accountId }),
      await listWaitingThreads({ entityId: E }),
    ];
    expect(JSON.stringify(lists[0])).toContain(customer.threadId);
    expect(JSON.stringify(lists)).not.toContain('₹');
    expect(FIGURES.filter((figure) => JSON.stringify(lists).includes(figure))).toEqual([]);
  });
});
