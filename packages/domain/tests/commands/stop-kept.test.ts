import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type CreateLeadResultDto,
  type CustomerChangeDto,
  type InboundWhatsAppRecorded,
  type LeadIngestResultDto,
  type Principal,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  principalFor,
  testPhone,
  testTag,
  whatsappChannel,
  type WhatsAppChannelFixture,
  whatsappCustomer,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { defineCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { addContact } from '../../src/commands/crm/add-contact';
import { anonymiseStaleLeads } from '../../src/commands/crm/anonymise-stale-leads';
import { recordConsent } from '../../src/commands/crm/consent';
import { createLead } from '../../src/commands/crm/create-lead';
import { ingestLead } from '../../src/commands/crm/ingest-lead';
import { updateContact } from '../../src/commands/crm/customer';
import { createReferralPartner } from '../../src/commands/crm/referrals';
import {
  recordInboundWhatsApp,
  recordWhatsAppOptIn,
  recordWhatsAppOptOut,
} from '../../src/commands/messaging/platform';
import { erasePrivacyRequest } from '../../src/commands/privacy/requests';
import { commitAccountBatch } from '../../src/imports/commit-accounts';
import { commitLeadBatch } from '../../src/imports/commit-leads';
import { stopSignsOf } from '../../src/messaging/stop-signs';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { heldCommand, waitUntilOneWaitsOn } from '../held-command';
import {
  customer,
  eraseNow,
  erasureExecutive,
  erase,
  inHand,
  placesOf,
  reasonOf,
  run as pressed,
  seenNow,
  type Customer,
} from './erasure-support';
import { age, answerOf } from './retention-support';

/**
 * A STOP stays in force after its number is erased (docs/runs/phase7/fu-stop-kept.md): every way a
 * number leaves keeps a sign of one that stopped, every way one comes in stands it as stopped again
 * in all four companies, and START or a new consent alone takes that off. Each test makes a number no
 * other run used.
 */

afterAll(closeDb);
vi.setConfig({ testTimeout: 60_000 });

const COMPANIES = [1, 2, 3, 4] as const;
const channels = new Map<number, WhatsAppChannelFixture>();
let exec: Principal;
let caller: Principal;

const workers = (entityIds: number[] = [1]): Principal => ({
  ...principalFor('system:workers', entityIds),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
  kind: 'system',
});

function run<T>(who: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(who, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;
}

beforeAll(async () => {
  exec = await erasureExecutive();
  caller = await createTestPrincipal('tele_caller_cc', [1], { teamId: await createTestTeam(1) });
  for (const id of COMPANIES) channels.set(id, await whatsappChannel(id));
});

const freshNumber = () => `+91${testPhone()}`;

/** A message from the number to a company, as the platform records it. */
function receive(e164: string, entityId = 1, at = new Date()): Promise<InboundWhatsAppRecorded> {
  return run(workers([entityId]), recordInboundWhatsApp, {
    phoneNumberId: channels.get(entityId)?.phoneNumberId ?? '',
    waId: e164.slice(1),
    providerMessageId: `wamid.${newId()}`,
    kind: 'text',
    body: 'Hello',
    buttonPayload: null,
    sentAt: at.toISOString(),
    handledBy: 'assistant',
  });
}

const word = (command: AnyCommand, threadId: string, e164: string, at = new Date(), entityId = 1) =>
  run<{ newly: boolean }>(workers([entityId]), command, {
    entityId,
    threadId,
    at: at.toISOString(),
    waId: e164.slice(1),
  });
const stop = (threadId: string, e164: string, at?: Date) =>
  word(recordWhatsAppOptOut, threadId, e164, at);
const start = (threadId: string, e164: string, at?: Date, entityId?: number) =>
  word(recordWhatsAppOptIn, threadId, e164, at, entityId);

/** The sign of the number on the list, by the secret that signs here. */
const signOf = (e164: string) => stopSignsOf(e164)[0]?.[1] ?? '';
const listed = async (e164: string): Promise<number> =>
  asMigrator(async (m) => {
    const [row] = await m<{ n: number }[]>`
      select count(*)::int as n from whatsapp_stops where sign = ${signOf(e164)}`;
    return row?.n ?? 0;
  });

/** Whether a send to the number is refused, asked as every check before a send asks it. */
const stopped = async (e164: string): Promise<boolean> =>
  asMigrator(async (m) => {
    const [row] = await m<{ s: boolean }[]>`
      select app.whatsapp_number_opted_out(${e164}, null) as s`;
    return row?.s ?? false;
  });

/** What becomes of a message written for the number in each company, on a chat it opens there. */
async function sendsRefusedIn(e164: string): Promise<number[]> {
  const refused: number[] = [];
  for (const entityId of COMPANIES) {
    const chat = await receive(e164, entityId);
    const answer = await asMigrator(async (m) => {
      try {
        await m.begin(async (tx) => {
          await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind,
                                                  body_masked, status, sent_by)
            values (${newId()}, ${entityId}, ${chat.threadId}, 'outbound', 'text', 'Hello', 'queued',
                    ${exec.id})`;
          throw new Error('sent');
        });
      } catch (e) {
        return (e as Error).message;
      }
      return 'sent';
    });
    if (answer.includes('opted out')) refused.push(entityId);
    else expect(answer).toBe('sent');
  }
  return refused;
}

/** A customer of company 1 who wrote STOP on WhatsApp. */
async function whoStopped(e164 = freshNumber()): Promise<Customer & { threadId: string }> {
  const c = await customer({ phone: e164 });
  const chat = await receive(e164);
  await stop(chat.threadId, e164);
  expect(await stopped(e164)).toBe(true);
  return { ...c, threadId: chat.threadId };
}

/** A number that said STOP and whose every trace but the sign is gone. */
async function forgotten(): Promise<string> {
  const c = await whoStopped();
  await erase({ kind: 'contact', id: c.person }, 'erase');
  expect(await listed(c.phone)).toBe(1);
  return c.phone;
}

const leadInput = (phone: string, extra: object = {}) => ({
  entityId: 1,
  pipelineKey: 'farmer_pumps',
  sourceCode: 'walk_in',
  contact: { name: `Person ${testTag(8)}`, phone },
  account: { type: 'farm' },
  ...extra,
});

describe('a number that leaves', () => {
  it('leaves its sign, and nothing of itself, when its person is erased on request', async () => {
    const c = await whoStopped();
    await erase({ kind: 'contact', id: c.person }, 'erase');
    expect(await listed(c.phone)).toBe(1);
    expect(await placesOf([c.phone.slice(-10)])).toEqual([]);
    // The sign stands on the list and nowhere else: no audit row, event or answer holds it.
    expect(await placesOf([signOf(c.phone)])).toEqual(['whatsapp_stops.sign']);
    const [row] = await asMigrator(
      (m) => m<{ key_id: string; today: boolean }[]>`
        select key_id, stopped_on = (now() at time zone 'Asia/Kolkata')::date as today
          from whatsapp_stops where sign = ${signOf(c.phone)}`,
    );
    expect(row).toEqual({ key_id: 'local', today: true });
  });

  it('leaves none when it did not stop, or said START after its STOP', async () => {
    const quiet = await customer();
    await receive(quiet.phone);
    await erase({ kind: 'contact', id: quiet.person }, 'erase');
    expect(await listed(quiet.phone)).toBe(0);

    const back = await whoStopped();
    await start(back.threadId, back.phone, new Date(Date.now() + 2_000));
    await erase({ kind: 'contact', id: back.person }, 'erase');
    expect(await listed(back.phone)).toBe(0);
  });

  it('is not erased when it stopped after the signs were made: nothing goes, and asking again works', async () => {
    const c = await whoStopped();
    const requestId = await inHand('erasure', { kind: 'contact', id: c.person });
    const bare = asPrincipal(exec, ({ tx }) =>
      tx.execute(
        sql`select app.erase_privacy_subject(1::smallint, ${requestId}::uuid, '{}'::jsonb)`,
      ),
    );
    await expect(bare).rejects.toMatchObject({
      cause: { constraint_name: 'privacy_stop_unsigned' },
    });
    expect(await placesOf([c.phone.slice(-10)])).not.toEqual([]);
    expect(await listed(c.phone)).toBe(0);
    await eraseNow(requestId);
    expect(await listed(c.phone)).toBe(1);
  });

  it('keeps its customer for the next night when the clean-up of old leads has no sign for it', async () => {
    const [with_, without] = [await whoStopped(), await customer()];
    await age(with_.account, without.account);
    const answer = await answerOf([with_.lead, without.lead]);
    expect(answer).toMatchObject({ failed: 0, unsigned: 1 });
    expect(answer.leads.map((l) => l.id)).toEqual([without.lead]);
    expect(await placesOf([with_.phone.slice(-10)])).not.toEqual([]);
    expect(await listed(with_.phone)).toBe(0);
  });

  it('leaves its sign in the clean-up of old leads and old chats, by the command of the night', async () => {
    const c = await whoStopped();
    await age(c.account);
    // A chat of nobody, in which STOP was written long ago.
    const alone = freshNumber();
    const chat = await receive(alone);
    await stop(chat.threadId, alone);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        const at = '2001-06-01T00:00:00Z';
        await tx`update whatsapp_threads set created_at = ${at}, last_inbound_at = ${at} where id = ${chat.threadId}`;
        await tx`update whatsapp_messages set created_at = ${at} where thread_id = ${chat.threadId}`;
      }),
    );
    let after: unknown = null;
    do {
      const batch = await run<{ next: unknown; failedCustomers: number }>(
        workers(),
        anonymiseStaleLeads,
        { entityId: 1, after },
      );
      after = batch.next;
    } while (after !== null);
    for (const e164 of [c.phone, alone]) {
      expect(await placesOf([e164.slice(-10)])).toEqual([]);
      expect(await listed(e164)).toBe(1);
    }
  });

  it('is stopped still on another customer who has it, with no sign made, and leaves one as that goes too', async () => {
    const c = await whoStopped();
    const other = await customer({ phone: c.phone });
    await erase({ kind: 'contact', id: c.person }, 'erase');
    expect(await listed(c.phone)).toBe(0);
    expect(await stopped(c.phone)).toBe(true);
    await erase({ kind: 'contact', id: other.person }, 'erase');
    expect(await listed(c.phone)).toBe(1);
  });

  it('leaves its sign when a person takes it off a customer’s person, and only when it stopped', async () => {
    const c = await whatsappCustomer(1);
    const [stopping, quiet] = [freshNumber(), freshNumber()];
    const edit = (input: object) =>
      pressed<CustomerChangeDto>(c.owner, updateContact, {
        entityId: 1,
        accountId: c.accountId,
        contactId: c.contactId,
        ...input,
      });
    const added = await edit({
      addPhones: [stopping, quiet].map((phone) => ({ phone, isWhatsapp: true })),
    });
    expect(added).not.toHaveProperty('whatsappStopped');
    const ids = await asMigrator(
      (m) => m<{ id: string; e164: string }[]>`
        select id, e164 from contact_phones where e164 = any (${[stopping, quiet]}::text[])`,
    );
    // Its chat is cleaned away, so the phone alone has it, and the STOP with it.
    const chat = await receive(stopping);
    await stop(chat.threadId, stopping);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`select app.keep_whatsapp_stops('{}', array[${chat.threadId}]::uuid[], '{}', true)`;
        await tx`update whatsapp_threads set wa_id = null where id = ${chat.threadId}`;
      }),
    );
    expect(await stopped(stopping)).toBe(true);
    await edit({ removePhoneIds: ids.map((p) => p.id) });
    expect(await listed(stopping)).toBe(1);
    expect(await listed(quiet)).toBe(0);
    // Typed in again, on a person who is there.
    const again = await edit({ addPhones: [{ phone: stopping, isWhatsapp: true }] });
    expect(again.whatsappStopped).toBe(true);
    expect(await stopped(stopping)).toBe(true);
  });

  it('is refused with another number’s sign', async () => {
    const [one, two] = [await whoStopped(), await whoStopped()];
    const ids = await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from contact_phones where contact_id = any (${[one.person, two.person]}::uuid[])`,
    );
    const signs = Object.fromEntries(ids.map((p) => [p.id, stopSignsOf(one.phone)]));
    await expect(
      asMigrator(
        (m) => m`select app.keep_whatsapp_stops(${ids.map((p) => p.id)}::uuid[],
                          ${[one.threadId, two.threadId]}::uuid[], ${m.json(signs)}, true)`,
      ),
    ).rejects.toMatchObject({ constraint_name: 'whatsapp_stop_sign_repeated' });
  });

  it('cannot be deleted or changed past the function that keeps its sign, whoever tries', async () => {
    const c = await whoStopped();
    const tries = [
      (m: Parameters<Parameters<typeof asMigrator>[0]>[0]) =>
        m`delete from contact_phones where contact_id = ${c.person}`,
      (m: Parameters<Parameters<typeof asMigrator>[0]>[0]) =>
        m`update contact_phones set e164 = ${freshNumber()} where contact_id = ${c.person}`,
      (m: Parameters<Parameters<typeof asMigrator>[0]>[0]) =>
        m`update whatsapp_threads set wa_id = null where id = ${c.threadId}`,
    ];
    for (const attempt of tries) {
      await expect(asMigrator((m) => attempt(m))).rejects.toMatchObject({
        constraint_name: 'whatsapp_stop_unsigned',
      });
    }
    const quiet = await customer();
    await asMigrator((m) => m`delete from contact_phones where contact_id = ${quiet.person}`);
  });
});

const batchOf = (name: string, commit: 'leads' | 'accounts') =>
  defineCommand({
    name,
    permission: 'crm.account.write',
    minScope: 'own',
    auditFields: [],
    input: z.object({ rows: z.array(z.object({ rowNo: z.number(), input: z.unknown() })) }),
    output: z.number(),
    async handler(ctx, { rows }) {
      if (commit === 'leads') return (await commitLeadBatch(ctx, ctx.tx, newId(), rows)).length;
      const read = rows as Parameters<typeof commitAccountBatch>[2];
      return (await commitAccountBatch(ctx, ctx.tx, read)).created.length;
    },
  });
const leadBatch = batchOf('test.stops.lead_batch', 'leads');
const accountBatch = batchOf('test.stops.account_batch', 'accounts');

const ingest = (phone: string, extra: object = {}) =>
  run<LeadIngestResultDto>(workers(), ingestLead, {
    entityId: 1,
    channel: 'website',
    pipelineKey: 'farmer_pumps',
    externalId: newId(),
    contact: { name: 'Sunita Devi', phone },
    ...extra,
  });

/** Every way a number comes in, each by its own command. */
const WAYS_IN: [string, (e164: string) => Promise<unknown>][] = [
  ['a lead typed in', (e164) => run(caller, createLead, leadInput(e164))],
  [
    'a person added to a customer',
    async (e164) => {
      const c = await whatsappCustomer(1);
      return run(c.owner, addContact, {
        accountId: c.accountId,
        entityId: 1,
        name: 'Second Person',
        role: 'family',
        phone: e164,
        preferredLanguage: 'hinglish',
      });
    },
  ],
  [
    'an import of leads',
    (e164) =>
      run(caller, leadBatch, {
        rows: [
          { rowNo: 1, input: leadInput(freshNumber()) },
          { rowNo: 2, input: leadInput(e164) },
        ],
      }),
  ],
  [
    'an import of customers',
    (e164) =>
      run(exec, accountBatch, {
        rows: [
          {
            rowNo: 1,
            input: {
              entityIds: [1, 2],
              contact: { name: 'Imported Person', phone: e164 },
              account: { type: 'farm', name: 'Imported Farm' },
            },
          },
        ],
      }),
  ],
  [
    'a new referral partner',
    (e164) =>
      run(exec, createReferralPartner, { entityId: 1, name: 'Partner Person', phone: e164 }),
  ],
  [
    'a number added to a person who is there',
    async (e164) => {
      const c = await whatsappCustomer(1);
      return pressed(c.owner, updateContact, {
        entityId: 1,
        accountId: c.accountId,
        contactId: c.contactId,
        addPhones: [{ phone: e164, isWhatsapp: true }],
      });
    },
  ],
  ['an enquiry form, or a call from an unknown number', (e164) => ingest(e164)],
  ['a message on WhatsApp', (e164) => receive(e164, 2)],
];

describe('a stopped number that comes back', () => {
  it.each(WAYS_IN)(
    'by %s stands as stopped at once, and no company can write to it',
    async (_, comeIn) => {
      const e164 = await forgotten();
      await comeIn(e164);
      expect(await stopped(e164)).toBe(true);
      // The STOP is on the number again, so the list has let it go.
      expect(await listed(e164)).toBe(0);
      expect(await sendsRefusedIn(e164)).toEqual([...COMPANIES]);
    },
  );

  it('stands as stopped in a chat it opens later, which says so itself', async () => {
    const e164 = await forgotten();
    await run(caller, createLead, leadInput(e164));
    const chat = await receive(e164, 3);
    expect(chat.optedOut).toBe(true);
    const [thread] = await asMigrator(
      (m) => m<{ stopped: boolean }[]>`
        select opted_out_at is not null as stopped from whatsapp_threads where id = ${chat.threadId}`,
    );
    expect(thread?.stopped).toBe(true);
  });

  it('leaves its sign again when it goes again', async () => {
    const e164 = await forgotten();
    const lead = await run<CreateLeadResultDto>(caller, createLead, leadInput(e164));
    expect(await listed(e164)).toBe(0);
    await erase({ kind: 'contact', id: lead.contact?.id ?? '' }, 'erase');
    expect(await listed(e164)).toBe(1);
    expect(await placesOf([e164.slice(-10)])).toEqual([]);
  });

  it('is told to whoever types it, in the same words whoever had it before, and to nobody who does not', async () => {
    const e164 = await forgotten();
    const back = await run<CreateLeadResultDto>(caller, createLead, leadInput(e164));
    expect(back.whatsappStopped).toBe(true);
    // Somebody else's number that stopped, still on record in another company.
    const here = await whoStopped();
    const typed = await run<CreateLeadResultDto>(
      caller,
      createLead,
      leadInput(here.phone, { entityId: 1, contact: { name: 'Quite Another', phone: here.phone } }),
    ).catch((e: unknown) => e as { details?: { reason?: string } });
    expect(typed).toSatisfy(
      (t: { whatsappStopped?: true; details?: { reason?: string } }) =>
        t.whatsappStopped === true || t.details?.reason === 'customer_held_by_colleague',
    );
    const c = await whatsappCustomer(1);
    const person = await run<CustomerChangeDto>(c.owner, addContact, {
      accountId: c.accountId,
      entityId: 1,
      name: 'Second Person',
      role: 'family',
      phone: await forgotten(),
      preferredLanguage: 'hinglish',
    });
    expect(person.whatsappStopped).toBe(true);
    const free = await run<CreateLeadResultDto>(caller, createLead, leadInput(freshNumber()));
    expect(free).not.toHaveProperty('whatsappStopped');
  });

  it('may be written to when it comes with a new WhatsApp consent, and not with a consent to calls', async () => {
    const consent = (channel: string) => ({
      consent: { channel, purpose: 'service', source: 'verbal', textVersion: 'v1' },
    });
    const yes = await forgotten();
    const lead = await run<CreateLeadResultDto>(
      caller,
      createLead,
      leadInput(yes, consent('whatsapp')),
    );
    expect(lead).not.toHaveProperty('whatsappStopped');
    expect(await stopped(yes)).toBe(false);
    expect(await listed(yes)).toBe(0);

    const calls = await forgotten();
    await run(caller, createLead, leadInput(calls, consent('call')));
    expect(await stopped(calls)).toBe(true);

    // A form ticked before the day of the STOP, which reaches the BOS late.
    const late = await forgotten();
    const ticked = (at: Date) => ({
      consent: {
        channels: ['whatsapp'],
        purpose: 'service',
        textVersion: 'form-v1',
        givenAt: at.toISOString(),
      },
    });
    await ingest(late, ticked(new Date(Date.now() - 3 * 86_400_000)));
    expect(await stopped(late)).toBe(true);
    const now = await forgotten();
    await ingest(now, ticked(new Date()));
    expect(await stopped(now)).toBe(false);
  });

  it('may be written to once a consent is recorded for it, or it says START, and leaves no sign then', async () => {
    const agreed = await forgotten();
    const lead = await run<CreateLeadResultDto>(caller, createLead, leadInput(agreed));
    await run(caller, recordConsent, {
      entityId: 1,
      accountId: lead.account.id,
      contactId: lead.contact?.id,
      channel: 'whatsapp',
      purpose: 'service',
      source: 'verbal',
      textVersion: 'v1',
      givenAt: new Date().toISOString(),
    });
    expect(await stopped(agreed)).toBe(false);
    await erase({ kind: 'contact', id: lead.contact?.id ?? '' }, 'erase');
    expect(await listed(agreed)).toBe(0);

    // START is itself the message that brings the number back.
    const again = await forgotten();
    const at = new Date();
    const chat = await receive(again, 3, at);
    expect(chat.optedOut).toBe(true);
    expect((await start(chat.threadId, again, at, 3)).newly).toBe(true);
    expect(await stopped(again)).toBe(false);
    expect(await sendsRefusedIn(again)).toEqual([]);
  });

  it('is found by a secret that signed before, and refused loudly when that secret is lost', async () => {
    const saved = process.env.WHATSAPP_STOP_KEYS;
    const e164 = await forgotten();
    try {
      process.env.WHATSAPP_STOP_KEYS =
        'after:a phrase of words that signs from now on,local:whatsapp-stops-on-this-machine-only';
      const c = await whoStopped();
      await erase({ kind: 'contact', id: c.person }, 'erase');
      const [row] = await asMigrator(
        (m) =>
          m<
            { key_id: string }[]
          >`select key_id from whatsapp_stops where sign = ${signOf(c.phone)}`,
      );
      expect(row?.key_id).toBe('after');
      // The secret that signed is gone from the settings: no new number is taken in unlooked-up.
      process.env.WHATSAPP_STOP_KEYS = 'after:a phrase of words that signs from now on';
      const number = freshNumber();
      await expect(run(caller, createLead, leadInput(number))).rejects.toMatchObject({
        code: 'internal',
        details: { reason: 'new_numbers_cannot_be_saved' },
        cause: { cause: { constraint_name: 'whatsapp_stop_key_missing' } },
      });
      expect(await placesOf([number.slice(-10)])).toEqual([]);
      process.env.WHATSAPP_STOP_KEYS =
        'after:a phrase of words that signs from now on,local:whatsapp-stops-on-this-machine-only';
      await run(caller, createLead, leadInput(e164));
      expect(await stopped(e164)).toBe(true);
      await run(caller, createLead, leadInput(c.phone));
      expect(await stopped(c.phone)).toBe(true);
    } finally {
      if (saved === undefined) Reflect.deleteProperty(process.env, 'WHATSAPP_STOP_KEYS');
      else process.env.WHATSAPP_STOP_KEYS = saved;
      // Nobody else has that secret, and the intake refuses every number while a sign needs it.
      await asMigrator((m) => m`delete from whatsapp_stops where key_id = 'after'`);
    }
  });
});

describe('two at once', () => {
  it('stands as stopped on both when it comes in twice at the same moment', async () => {
    const e164 = await forgotten();
    const first = await heldCommand(workers(), recordInboundWhatsApp, {
      phoneNumberId: channels.get(1)?.phoneNumberId ?? '',
      waId: e164.slice(1),
      providerMessageId: `wamid.${newId()}`,
      kind: 'text',
      body: 'Hello',
      buttonPayload: null,
      sentAt: new Date().toISOString(),
      handledBy: 'assistant',
    });
    const second = receive(e164, 2);
    await waitUntilOneWaitsOn(first.pid);
    await first.commit();
    expect((await second).optedOut).toBe(true);
    expect(await listed(e164)).toBe(0);
    expect(await sendsRefusedIn(e164)).toEqual([...COMPANIES]);
  });

  it('is stopped when it comes in while its old customer is being erased', async () => {
    const c = await whoStopped();
    const requestId = await inHand('erasure', { kind: 'contact', id: c.person });
    const erasing = await heldCommand(exec, erasePrivacyRequest, {
      entityId: 1,
      requestId,
      confirm: true,
      seen: await seenNow(requestId),
    });
    const coming = receive(c.phone, 2);
    await waitUntilOneWaitsOn(erasing.pid);
    await erasing.commit();
    expect((await coming).optedOut).toBe(true);
    expect(await stopped(c.phone)).toBe(true);
    expect(await listed(c.phone)).toBe(0);
  });

  it.each(['START', 'the erasure'])(
    'ends as not stopped when START and the erasure meet and %s is first',
    async (first) => {
      const c = await whoStopped();
      const at = new Date(Date.now() + 2_000);
      if (first === 'START') await start(c.threadId, c.phone, at);
      await erase({ kind: 'contact', id: c.person }, 'erase');
      if (first !== 'START') {
        expect(await listed(c.phone)).toBe(1);
        await start(c.threadId, c.phone, at);
      }
      expect(await listed(c.phone)).toBe(0);
      expect((await receive(c.phone, 2)).optedOut).toBe(false);
    },
  );

  it.each([false, true])(
    'keeps a STOP handled only after its chat was erased (the number is back: %s)',
    async (back) => {
      const c = await customer();
      const chat = await receive(c.phone);
      const said = new Date();
      await erase({ kind: 'contact', id: c.person }, 'erase');
      if (back) await run(caller, createLead, leadInput(c.phone));
      await stop(chat.threadId, c.phone, said);
      expect(await listed(c.phone)).toBe(back ? 0 : 1);
      if (!back) await run(caller, createLead, leadInput(c.phone));
      expect(await stopped(c.phone)).toBe(true);
    },
  );

  it('does not take a STOP off by a START sent before it', async () => {
    const e164 = freshNumber();
    const chat = await receive(e164);
    await stop(chat.threadId, e164, new Date());
    expect((await start(chat.threadId, e164, new Date(Date.now() - 60_000))).newly).toBe(false);
    expect(await stopped(e164)).toBe(true);
  });
});

describe('START', () => {
  it('gives a withdrawn WhatsApp consent again, for service alone, and says so on the timeline', async () => {
    const c = await customer();
    await asMigrator(async (m) => {
      for (const purpose of ['service', 'promotional']) {
        await m`insert into consents (id, contact_id, channel, purpose, source, text_version, given_at, created_by)
          values (${newId()}, ${c.person}, 'whatsapp', ${purpose}, 'verbal', 'v1', now() - interval '1 day', ${exec.id})`;
      }
    });
    const chat = await receive(c.phone);
    await stop(chat.threadId, c.phone);
    await start(chat.threadId, c.phone, new Date(Date.now() + 2_000));
    const rows = await asMigrator(
      (m) => m<{ purpose: string; source: string }[]>`
        select purpose, source from consents where contact_id = ${c.person} and withdrawn_at is null`,
    );
    expect(rows).toEqual([{ purpose: 'service', source: 'whatsapp_opt_in' }]);
    const told = await asMigrator(
      (m) => m<{ type: string }[]>`
        select type from activities where account_id = ${c.account} and type = 'consent_recorded'`,
    );
    expect(told).toHaveLength(1);
    expect(await stopped(c.phone)).toBe(false);
  });

  it('is the platform’s alone, and its audit row names no number', async () => {
    const e164 = freshNumber();
    const chat = await receive(e164);
    await stop(chat.threadId, e164);
    const input = {
      entityId: 1,
      threadId: chat.threadId,
      at: new Date(Date.now() + 2_000).toISOString(),
      waId: e164.slice(1),
    };
    await expect(run(caller, recordWhatsAppOptIn, input)).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(await reasonOf(run(workers([2]), recordWhatsAppOptIn, { ...input, entityId: 2 }))).toBe(
      'whatsapp_thread_missing',
    );
    await run(workers(), recordWhatsAppOptIn, input);
    const rows = await asMigrator(
      (m) => m<{ text: string }[]>`
        select to_jsonb(l)::text as text from audit_logs l where aggregate_id = ${chat.threadId}`,
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.text).not.toContain(e164.slice(-10));
  });
});
