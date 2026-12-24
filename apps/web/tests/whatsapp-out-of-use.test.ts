import { newId, type Principal, type WhatsAppMessageQueued } from '@shakti/contracts';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  createTestUser,
  dueMilestone,
  onFormerNumber,
  paymentDueTemplate,
  principalFor,
  reminderCustomer,
  testTag,
  tierId,
  whatsappChannel,
  type ReminderCustomer,
} from '@shakti/db/testing';
import {
  archiveEntityChannel,
  claimWhatsAppMessage,
  deliverDocumentRequest,
  executeCommand,
  memoryKeyValue,
  queueWhatsAppAnswer,
  queueWhatsAppMessage,
  recordWhatsAppOptOut,
  requestDocuments,
  requestTemplate,
  restoreEntityChannel,
  sendPaymentReminder,
  sendWhatsAppMessage,
  sendWhatsAppMilestone,
  type KeyValue,
} from '@shakti/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { WhatsAppClient } from '../src/integrations/whatsapp/client';
import { systemWorkersPrincipal } from '../src/workers/events/system-principal';
import { sendQueuedMessage } from '../src/workers/messaging/send';
import { sweepWaitingMessages } from '../src/workers/messaging/sweep-waiting';

// A company's WhatsApp number put out of use while messages to its customers wait
// (docs/runs/phase7/fu-told-whatsapp.md), on real Postgres: each command that queues a message to
// a customer, then the messaging worker with a fake client, and the hourly sweep of those that
// hung before. Company 1 is the suite's; every customer is new, every name and number made up.
const E = 1;
const RUN = testTag(8);

let exec: Principal;
let manager: Principal;
let channelId: string;
const names = { plain: `oou_plain_${RUN}`, order: `oou_order_${RUN}`, quote: `oou_quote_${RUN}` };

const workers = (): Principal => systemWorkersPrincipal(E);
const run = <T>(
  principal: Principal,
  command: Parameters<typeof executeCommand>[2],
  input: unknown,
) =>
  executeCommand(principal, { entityIds: [E], requestId: newId() }, command, input) as Promise<T>;

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  const pm = await createTestUser([{ entityId: E, roleKey: 'project_manager' }]);
  manager = principalFor('project_manager', [E], { id: pm.id });
  channelId = (await whatsappChannel(E)).channelId;
  await paymentDueTemplate(E, exec, { withQr: false });
  await asMigrator(async (m) => {
    const add = async (name: string, params: string[], purpose: string | null) => {
      const id = newId();
      await m`insert into whatsapp_templates (id, entity_id, name, label, category, status, purpose,
                 params, created_by)
        values (${id}, ${E}, ${name}, 'Out of use test template', 'utility', 'approved', ${purpose},
                ${m.json(params)}, ${exec.id}) on conflict do nothing`;
      return id;
    };
    await add(names.plain, [], null);
    await add(`oou_papers_${RUN}`, ['Papers'], 'documents_requested');
    await m`update whatsapp_templates set status = 'approved'
             where entity_id = ${E} and purpose = 'documents_requested'`;
    const order = await add(names.order, ['Order', 'Total'], null);
    await m`insert into whatsapp_milestones (id, entity_id, milestone, template_id, is_active, created_by)
      values (${newId()}, ${E}, 'order_confirmed', ${order}, true, ${exec.id})
      on conflict (entity_id, milestone) do update set template_id = excluded.template_id, is_active = true`;
    // A quote's own message needs its PDF and its buttons, which are not this suite's: it is
    // written as the queue writes it.
    await add(names.quote, ['Quote', 'Total', 'Valid until'], null);
  });
});

afterAll(async () => {
  await asMigrator(
    (m) => m`update whatsapp_milestones set is_active = false
              where entity_id = ${E} and milestone in ('payment_due', 'order_confirmed')`,
  );
  await asMigrator(
    (m) => m`update whatsapp_templates set purpose = null where name = ${`oou_papers_${RUN}`}`,
  );
  await closeDb();
});

/** A customer with a chat, a consent and an open window. */
async function customer(): Promise<ReminderCustomer> {
  const c = await reminderCustomer(E);
  await asMigrator(
    (m) => m`update whatsapp_threads set window_open_until = now() + interval '20 hours'
              where id = ${c.threadId}`,
  );
  return c;
}

const textOf = async (c: ReminderCustomer): Promise<string> =>
  (
    await run<{ id: string }>(c.owner, sendWhatsAppMessage, {
      entityId: E,
      threadId: c.threadId,
      kind: 'text',
      body: 'Your engineer visits tomorrow.',
    })
  ).id;

async function orderOf(c: ReminderCustomer): Promise<{ orderId: string; projectId: string }> {
  const made = { orderId: newId(), projectId: newId() };
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                 round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${made.orderId}, ${E}, ${`OU/SO/2098-99/${made.orderId.slice(-8)}`}, '2098-99',
                ${c.accountId}, 'farm', ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0,
                0, 0, 0, now(), ${manager.id}, ${manager.id})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                 scheme, flow, owner_id, created_by)
        values (${made.projectId}, ${E}, ${`OU/PRJ/2098-99/${made.projectId.slice(-8)}`}, '2098-99',
                ${made.orderId}, ${c.accountId}, 'farmer_pumps', 'none', 'standard', ${manager.id},
                ${manager.id})`;
    }),
  );
  return made;
}

const inNurture = (c: ReminderCustomer) =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update opportunities set state = 'nurture' where id = ${c.opportunityId}`;
    }),
  );

/** Each way a message to a customer is queued; answers the message. */
const PATHS: readonly { name: string; queue: (c: ReminderCustomer) => Promise<string | null> }[] = [
  { name: 'a person’s text', queue: textOf },
  {
    name: 'a person’s template',
    queue: async (c) =>
      (
        await run<{ id: string }>(c.owner, sendWhatsAppMessage, {
          entityId: E,
          threadId: c.threadId,
          kind: 'template',
          templateName: names.plain,
          params: [],
        })
      ).id,
  },
  {
    name: 'a follow-up a caller approved',
    queue: async (c) => {
      await inNurture(c);
      return (
        await run<{ id: string }>(c.owner, requestTemplate, {
          entityId: E,
          opportunityId: c.opportunityId,
          occasion: 'nurture',
          templateName: names.plain,
        })
      ).id;
    },
  },
  {
    name: 'an answer of the platform',
    queue: async (c) =>
      (
        await run<{ messageId: string | null }>(workers(), queueWhatsAppAnswer, {
          entityId: E,
          threadId: c.threadId,
          messageId: newId(),
          answer: { kind: 'text', body: 'Your order is confirmed.' },
        })
      ).messageId,
  },
  {
    name: 'an order’s milestone',
    queue: async (c) =>
      (
        await run<{ messageId: string | null }>(workers(), sendWhatsAppMilestone, {
          entityId: E,
          milestone: 'order_confirmed',
          subjectKind: 'sales_order',
          subjectId: (await orderOf(c)).orderId,
          threadId: null,
          values: ['OU/SO/1', '₹1,000.00'],
        })
      ).messageId,
  },
  {
    name: 'a payment reminder',
    queue: async (c) => {
      const due = await dueMilestone(c, { dueOn: '2097-08-04' });
      return (
        await run<{ messageId: string | null }>(workers(), sendPaymentReminder, {
          entityId: E,
          milestoneId: due.milestoneId,
          remindedOn: '2097-08-04',
          values: ['OU/SO/1', 'Advance', '₹25,000.00', '04-08-2097'],
        })
      ).messageId;
    },
  },
  {
    name: 'the papers asked for',
    queue: async (c) => {
      const { projectId } = await orderOf(c);
      const asked = await run<{ id: string }>(manager, requestDocuments, {
        entityId: E,
        projectId,
        stepKey: 'survey',
      });
      return (
        await run<{ messageId: string | null }>(workers(), deliverDocumentRequest, {
          entityId: E,
          requestId: asked.id,
          documents: 'your latest electricity bill',
        })
      ).messageId;
    },
  },
  {
    name: 'the note that a STOP was taken',
    queue: async (c) => {
      await asMigrator(
        (
          m,
        ) => m`insert into whatsapp_templates (id, entity_id, name, label, category, status, purpose,
                   created_by)
          values (${newId()}, ${E}, ${`oou_stop_${RUN}`}, 'Stopped', 'utility', 'approved',
                  'opt_out_confirmation', ${exec.id}) on conflict do nothing`,
      );
      // Another suite's template of the purpose stands instead, approved or not.
      await asMigrator(
        (m) => m`update whatsapp_templates set status = 'approved'
                  where entity_id = ${E} and purpose = 'opt_out_confirmation'`,
      );
      await run(workers(), recordWhatsAppOptOut, {
        entityId: E,
        threadId: c.threadId,
        at: new Date().toISOString(),
      });
      const queued = await run<WhatsAppMessageQueued>(workers(), queueWhatsAppMessage, {
        entityId: E,
        threadId: c.threadId,
        purpose: 'opt_out_confirmation',
      });
      return queued.messageId;
    },
  },
];

const message = async (id: string | null) => {
  const [row] = await asMigrator(
    (m) => m<{ status: string; refusal: string | null; attempted: boolean }[]>`
      select status, refusal, send_attempted_at is not null as attempted
        from whatsapp_messages where id = ${id ?? ''}`,
  );
  return row === undefined ? undefined : { ...row };
};

/** The messaging worker with a fake client; `checked` runs once between its checks and the taking. */
function sender(options: { checked?: () => Promise<unknown>; none?: boolean } = {}) {
  const kv = memoryKeyValue();
  let checked = options.checked;
  const keyValue: KeyValue = {
    ...kv,
    get: async (key) => {
      const once = checked;
      checked = undefined;
      await once?.();
      return kv.get(key);
    },
  };
  const sent: string[] = [];
  const take = (to: string) => {
    sent.push(to);
    return Promise.resolve({ messageId: `wamid.${newId()}`, waId: undefined });
  };
  const client: WhatsAppClient = {
    sendText: (m) => take(m.to),
    sendTemplate: (m) => take(m.to),
  };
  const send = (messageId: string | null) =>
    sendQueuedMessage(
      { eventId: newId(), entityId: E, messageId: messageId ?? '' },
      {
        principal: workers(),
        keyValue,
        requestId: newId(),
        now: () => new Date(),
        client: () => (options.none === true ? undefined : client),
        hosted: false,
        buttonSecret: 'out-of-use-web-test-phrase',
        store: undefined,
        siteUrl: undefined,
      },
    );
  return { sent, send };
}

const REFUSED = { status: 'refused', refusal: 'number_out_of_use', attempted: false };

describe('a number put out of use while a message waits', () => {
  it.each(PATHS)('refuses $name, once', async ({ queue }) => {
    const c = await customer();
    const id = await queue(c);
    expect(id).not.toBeNull();
    await onFormerNumber(c.threadId);
    const worker = sender();
    expect(await worker.send(id)).toMatchObject({
      status: 'refused',
      refusal: 'number_out_of_use',
    });
    expect(await worker.send(id)).toMatchObject({ status: 'skipped' });
    expect(worker.sent).toEqual([]);
    expect(await message(id)).toEqual(REFUSED);
  });

  it.each(PATHS)('sends $name while it is in use', async ({ queue }) => {
    const c = await customer();
    const worker = sender();
    expect(await worker.send(await queue(c))).toMatchObject({ status: 'sent' });
    expect(worker.sent).toEqual([c.waId]);
  });

  it('refuses it too between the worker’s checks and the sending, each time', async () => {
    for (let round = 0; round < 5; round += 1) {
      const c = await customer();
      const id = await textOf(c);
      const worker = sender({ checked: () => onFormerNumber(c.threadId) });
      expect(await worker.send(id)).toMatchObject({ refusal: 'number_out_of_use' });
      expect(worker.sent).toEqual([]);
      expect(await message(id)).toEqual(REFUSED);
    }
  });

  it('sends it when the number came back before the refusal was written', async () => {
    const c = await customer();
    const id = await textOf(c);
    await run(exec, archiveEntityChannel, { entityId: E, channelId });
    const back = { done: false };
    const restore = async () => {
      back.done = true;
      await run(exec, restoreEntityChannel, { entityId: E, channelId });
    };
    try {
      const worker = sender({ checked: restore });
      expect(await worker.send(id)).toMatchObject({ status: 'sent' });
      expect(worker.sent).toHaveLength(1);
    } finally {
      if (!back.done) await restore();
    }
  });

  it('still waits on a number in use that WhatsApp is not set up for', async () => {
    const c = await customer();
    const id = await textOf(c);
    await expect(sender({ none: true }).send(id)).rejects.toMatchObject({
      code: 'integration_unavailable',
    });
    expect(await message(id)).toMatchObject({ status: 'queued', attempted: false });
  });

  it('several workers and the sweep at one message: one of them settles it', async () => {
    for (let round = 0; round < 6; round += 1) {
      const c = await customer();
      const id = await textOf(c);
      const worker = sender();
      await Promise.allSettled([
        worker.send(id),
        onFormerNumber(c.threadId),
        worker.send(id),
        sweepWaitingMessages({ requestId: newId() }),
        worker.send(id),
      ]);
      // Whatever came first, the next look leaves nothing waiting.
      await worker.send(id);
      const after = await message(id);
      expect(worker.sent.length).toBe(after?.status === 'sent' ? 1 : 0);
      expect(['sent', 'refused']).toContain(after?.status);
    }
  }, 60_000);

  it('a person writing on such a chat is told at once, and nothing is queued', async () => {
    const c = await customer();
    await onFormerNumber(c.threadId);
    await expect(textOf(c)).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'whatsapp_number_out_of_use' },
    });
  });

  it('a follow-up goes on the chat whose number is in use, or on none', async () => {
    const c = await customer();
    await inNurture(c);
    await onFormerNumber(c.threadId);
    const ask = () =>
      run<{ threadId: string }>(c.owner, requestTemplate, {
        entityId: E,
        opportunityId: c.opportunityId,
        occasion: 'nurture',
        templateName: names.plain,
      });
    await expect(ask()).rejects.toMatchObject({ details: { reason: 'whatsapp_thread_missing' } });
    const now = newId();
    await asMigrator(
      (m) => m`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id,
                 contact_phone_id, opportunity_id, last_inbound_at, created_by)
        values (${now}, ${E}, ${channelId}, ${c.waId}, ${c.accountId}, ${c.phoneId},
                ${c.opportunityId}, now() - interval '3 days', ${c.owner.id})`,
    );
    expect((await ask()).threadId).toBe(now);
  });
});

describe('the sweep of messages that wait on a number out of use', () => {
  const sweep = () => sweepWaitingMessages({ requestId: newId() });

  it('refuses each once, sends nothing, and changes nothing when run again', async () => {
    const waiting: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const c = await customer();
      waiting.push(await textOf(c));
      await onFormerNumber(c.threadId);
    }
    // On the number in use, and one WhatsApp was handed already: neither is the sweep's.
    const other = await customer();
    const stays = await textOf(other);
    const taken = await customer();
    const handed = await textOf(taken);
    await run(workers(), claimWhatsAppMessage, { entityId: E, messageId: handed });
    await onFormerNumber(taken.threadId);

    const first = await sweep();
    expect(first.refused).toBeGreaterThanOrEqual(3);
    expect(first.failures).toBe(0);
    for (const id of waiting) expect(await message(id)).toEqual(REFUSED);
    expect(await message(stays)).toMatchObject({ status: 'queued', attempted: false });
    expect(await message(handed)).toMatchObject({ status: 'queued', attempted: true });
    const again = await sweep();
    expect(again).toMatchObject({ refused: 0, failures: 0 });
    // A worker that comes to one of them later sends nothing.
    const worker = sender();
    for (const id of waiting) {
      expect(await worker.send(id)).toMatchObject({ status: 'skipped' });
    }
    expect(worker.sent).toEqual([]);
  });

  it('reaches those behind a full page, and stops when its time is spent', async () => {
    const waiting: string[] = [];
    const c = await customer();
    for (let i = 0; i < 5; i += 1) waiting.push(await textOf(c));
    await onFormerNumber(c.threadId);
    expect((await sweepWaitingMessages({ requestId: newId(), budgetMs: 0 })).refused).toBe(0);
    const swept = await sweepWaitingMessages({ requestId: newId(), page: 2 });
    expect(swept.refused).toBeGreaterThanOrEqual(5);
    for (const id of waiting) expect(await message(id)).toEqual(REFUSED);
  });

  it('two sweeps at once refuse each once', async () => {
    const c = await customer();
    const id = await textOf(c);
    await sweep();
    await onFormerNumber(c.threadId);
    const both = await Promise.all([sweep(), sweep()]);
    expect(both.reduce((n, s) => n + s.refused, 0)).toBe(1);
    expect(both.reduce((n, s) => n + s.failures, 0)).toBe(0);
    expect(await message(id)).toEqual(REFUSED);
  });

  it('tells the sender of a quote that it did not reach the customer, once', async () => {
    const c = await customer();
    const messageId = newId();
    const quoteId = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id,
                   price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, state, sent_at,
                   subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
          values (${quoteId}, ${E}, ${`OU/Q/2098-99/${quoteId.slice(-8)}`}, '2098-99',
                  ${c.opportunityId}, ${c.accountId}, ${tierId('dealer')}, ${newId()}, 'none', '08',
                  'intra', now() + interval '9 days', 'sent', now(), 0, 0, 0, 0, 0, 0, 0, ${c.owner.id})`;
        await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind,
                   template_name, template_params, status, sent_by, created_at)
          values (${messageId}, ${E}, ${c.threadId}, 'outbound', 'template', ${names.quote},
                  '["Q1","10","1"]'::jsonb, 'queued', ${workers().id}, now())`;
        await tx`insert into whatsapp_milestone_sends (id, entity_id, milestone, subject_kind,
                   subject_id, occasion, thread_id, message_id, outcome, requested_by, created_by)
          values (${newId()}, ${E}, 'quote_sent', 'quote', ${quoteId}, '', ${c.threadId}, ${messageId},
                  'queued', ${manager.id}, ${workers().id})`;
      }),
    );
    await onFormerNumber(c.threadId);
    await sweep();
    await sweep();
    expect(await message(messageId)).toEqual(REFUSED);
    const told = await asMigrator(
      (m) => m<{ user_id: string }[]>`select user_id::text as user_id from notifications
         where type = 'whatsapp_quote_not_sent' and subject_id = ${quoteId}`,
    );
    expect(told.map((r) => r.user_id)).toEqual([manager.id]);
  });
});
