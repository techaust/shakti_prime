import {
  CONCIERGE_ACTION_TYPES,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type DocumentDto,
  type InboundCallRecordDto,
  type InboundWhatsAppRecorded,
  type Principal,
} from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  principalFor,
  RETENTION_CONTACT,
  testPhone,
  testTag,
  whatsappChannel,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { agentPrincipal } from '../../src/ai/runtime';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { recordAgentRun } from '../../src/commands/agents/record-run';
import { recordCopilotNote } from '../../src/commands/agents/notes';
import { dialCall } from '../../src/commands/calls/dial-call';
import { recordInboundCall } from '../../src/commands/calls/inbound-calls';
import { setDialPhone } from '../../src/commands/crm/caller-profiles';
import { setLeadQualification } from '../../src/commands/crm/lead-qualification';
import { createTask } from '../../src/commands/crm/tasks';
import { createTag, tagLead } from '../../src/commands/crm/tags';
import { fileDocument, unfileDocument } from '../../src/commands/documents/documents';
import { beginUpload } from '../../src/commands/files/begin-upload';
import { recordInboundWhatsApp } from '../../src/commands/messaging/platform';
import { sendWhatsAppMessage } from '../../src/commands/messaging/send-message';
import { handOffWhatsAppThread } from '../../src/commands/messaging/threads';
import { answerPrivacyRequest } from '../../src/commands/privacy/requests';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import {
  accounts,
  customer,
  erase,
  eraseSeen,
  erasureExecutive,
  inHand,
  join,
  run,
  seenNow,
  type Customer,
} from './erasure-support';
import {
  age,
  ageBut,
  AGED_SOURCES,
  clean,
  MONTHS,
  windowOf,
  workers,
  type Tx,
} from './retention-support';

/**
 * What counts as contact for the clean-up of old customers (`app.retention_contact()`): whatever a
 * customer, or somebody of ours about them, did in the period keeps the customer and everyone
 * joined into it. Each source is made by its real command where there is one, on a customer never
 * joined and on one joined into another; then every other date is moved back, so that source alone
 * can keep them: nobody goes, and once it is old too, they do.
 */

afterAll(closeDb);
vi.setConfig({ testTimeout: 60_000 });

const PROMO = '+911400000911';
const MISSED = '+918047119911';
const IVR = '+918047119912';
/** Another company of the group, and its lines. */
const SISTER = 2;
const SISTER_MISSED = '+918047119913';
const SISTER_IVR = '+918047119914';
const SHA = 'b'.repeat(64);

let exec: Principal;
let caller: Principal;
let phoneNumberId: string;
let sisterPhoneNumberId: string;

/** The company's active number for a channel, given one when it has none. */
async function channelOf(channel: string, number: string, entityId = 1): Promise<void> {
  await asMigrator(
    (m) => m`insert into entity_channels (id, entity_id, channel, number_e164, created_by)
      select ${newId()}, ${entityId}, ${channel}, ${number}, ${exec.id}
       where not exists (select 1 from entity_channels
                          where entity_id = ${entityId} and channel = ${channel} and is_active)`,
  );
}

beforeAll(async () => {
  exec = await erasureExecutive();
  ({ phoneNumberId } = await whatsappChannel(1));
  ({ phoneNumberId: sisterPhoneNumberId } = await whatsappChannel(SISTER));
  const user = await createTestUser([{ entityId: 1, roleKey: 'tele_caller_cc' }]);
  caller = await createTestPrincipal('tele_caller_cc', [1], { id: user.id });
  await channelOf('call_promo_140', PROMO);
  await channelOf('missed_call', MISSED);
  await channelOf('ivr', IVR);
  await channelOf('missed_call', SISTER_MISSED, SISTER);
  await channelOf('ivr', SISTER_IVR, SISTER);
  await run(caller, setDialPhone, { entityId: 1, phone: `+91${testPhone()}` });
});

/** Rows no command of ours writes for a customer without an order, written past the keys. */
const written = (write: (tx: Tx) => Promise<unknown>) =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await write(tx);
    }),
  );

const upload = async (c: Customer): Promise<string> =>
  (
    await run<{ fileId: string }>(exec, beginUpload, {
      entityId: 1,
      purpose: 'customer_document',
      bucket: 'memory',
      name: 'Electricity bill.jpg',
      contentType: 'image/jpeg',
      size: 120,
      sha256: SHA,
      accountId: c.account,
    })
  ).fileId;

/** A paper uploaded, checked and filed by the real command. */
async function filed(c: Customer): Promise<DocumentDto> {
  const fileId = await upload(c);
  await written(
    (tx) =>
      tx`update files set status = 'ready', scan_result = ${tx.json({
        verdict: 'not_scanned',
        sanitising: 'masked',
        lastFour: { aadhaar: [], bankAccount: [] },
      })} where id = ${fileId}`,
  );
  return withRequestContext(exec, {}, (context) =>
    runCommand(
      fileDocument,
      { context, audit, outbox, hosted: false },
      { entityId: 1, accountId: c.account, fileId, kind: 'site_photo', requirementKey: null },
    ),
  );
}

/** The platform's workers, in one company. */
const workersOf = (entityId: number): Principal =>
  entityId === 1
    ? workers
    : principalFor('system:workers', [entityId], { id: SYSTEM_WORKERS_PRINCIPAL_ID });

/** A message from the customer to a company's number, as the platform records it. */
const wrote = (c: Customer, entityId = 1) =>
  run<InboundWhatsAppRecorded>(workersOf(entityId), recordInboundWhatsApp, {
    phoneNumberId: entityId === 1 ? phoneNumberId : sisterPhoneNumberId,
    waId: c.phone.slice(1),
    providerMessageId: `wamid.contact.${newId()}`,
    kind: 'text',
    body: 'Is the pump in stock?',
    buttonPayload: null,
    sentAt: new Date().toISOString(),
    handledBy: 'assistant',
  });

/** A step of an assistant about the customer, in Shadow: recorded, and on nobody's list. */
function proposed(
  threadId: string | undefined,
  actionType: string,
  subjectType: string,
  subjectId: string,
  input: Record<string, unknown>,
) {
  return withRequestContext(
    agentPrincipal('agent:concierge', 1),
    threadId === undefined ? {} : { agentThreadId: threadId },
    (context) =>
      runCommand(
        recordAgentRun,
        { context, audit, outbox },
        {
          entityId: 1,
          agent: 'agent:concierge',
          purpose: 'whatsapp_reply',
          actionType,
          model: 'claude-sonnet-5-5',
          tokensIn: 3000,
          tokensOut: 120,
          costPaise: 9,
          durationMs: 1400,
          ended: 'completed',
          proposal: { input: { entityId: 1, ...input }, subjectType, subjectId },
        },
      ),
  );
}

const draft = async (c: Customer) => {
  const { threadId } = await wrote(c);
  await proposed(threadId, CONCIERGE_ACTION_TYPES.reply, 'account', c.account, {
    threadId,
    accountId: c.account,
    body: 'Thank you. Our team will call you soon.',
  });
  return threadId;
};

/** A duplicate card of the customer, or of the lead, that a person dismissed today. */
const dismissed = (kind: 'customer' | 'lead', a: string, b: string) =>
  written((tx) => {
    const [low, high] = [a, b].sort();
    const [one, other] =
      kind === 'customer'
        ? ['account_id', 'other_account_id']
        : ['opportunity_id', 'other_opportunity_id'];
    return tx`insert into duplicate_candidates (id, entity_id, kind, ${tx(one)}, ${tx(other)}, reason,
                                                confidence, state, decided_by, decided_at, created_by)
      values (${newId()}, 1, ${kind}, ${low ?? ''}, ${high ?? ''}, 'phone', 80, 'dismissed', ${exec.id},
              now(), ${exec.id})`;
  });

/** Nothing to do: the customer is new, and its own row is the contact. */
const NEW = () => Promise.resolve();

interface Source {
  /** The table whose dates are left as they are. */
  table: string;
  /** The contact, made now. */
  make: (c: Customer) => Promise<unknown>;
}

const SOURCES: Record<string, Source> = {
  'a new customer': { table: 'accounts', make: NEW },
  'a person of theirs': { table: 'contacts', make: NEW },
  'a person added to them': { table: 'account_contacts', make: NEW },
  'a phone number': { table: 'contact_phones', make: NEW },
  'a company that got to know them': { table: 'account_entities', make: NEW },
  'a site': { table: 'customer_sites', make: NEW },
  'a lead': { table: 'opportunities', make: NEW },
  'a consent': {
    table: 'consents',
    make: (c) =>
      asMigrator(
        (m) => m`insert into consents (id, contact_id, channel, purpose, source, text_version,
                                       created_by, given_at)
          values (${newId()}, ${c.person}, 'call', 'service', 'verbal', 'v1', ${exec.id}, now())`,
      ),
  },
  'a line on the timeline': {
    table: 'activities',
    make: (c) =>
      asMigrator(
        (m) => m`insert into activities (id, entity_id, opportunity_id, account_id, type, body,
                                         actor_principal_id)
          values (${newId()}, 1, ${c.lead}, ${c.account}, 'note', 'Asked again', ${exec.id})`,
      ),
  },
  'a task': {
    table: 'tasks',
    make: (c) =>
      run(exec, createTask, {
        entityId: 1,
        opportunityId: c.lead,
        assigneeId: exec.id,
        kind: 'follow_up',
        dueAt: new Date(Date.now() + 86_400_000).toISOString(),
      }),
  },
  'a call with a result': {
    table: 'calls',
    make: (c) =>
      asMigrator(
        (
          m,
        ) => m`insert into calls (id, entity_id, opportunity_id, caller_id, direction, number_series,
                                    disposition_id, attempt_no, started_at)
          select ${newId()}, 1, ${c.lead}, ${exec.id}, 'outbound', 'manual', d.id, 1, now()
            from call_dispositions d where d.entity_id is null and d.segment is null limit 1`,
      ),
  },
  'a call placed from the app, with no result written': {
    table: 'provider_calls',
    make: async (c) => {
      await asMigrator(async (m) => {
        await m`update opportunities set owner_id = ${caller.id} where id = ${c.lead}`;
        await m`update account_entities set owner_id = ${caller.id} where account_id = ${c.account}`;
        await m`update contact_phones set is_dnd = false, dnd_checked_at = now()
                 where contact_id = ${c.person}`;
      });
      // Eleven in the morning, inside calling hours whenever the suite runs.
      const day = new Date(Date.now() - 86_400_000).toLocaleDateString('en-CA', {
        timeZone: 'Asia/Kolkata',
      });
      // Each a little after the last, or it reads as a second press.
      dialled += 1;
      const now = new Date(new Date(`${day}T11:00:00+05:30`).getTime() + dialled * 180_000);
      await withRequestContext(caller, {}, (context) =>
        runCommand(
          dialCall,
          { context, audit, outbox, now },
          { entityId: 1, opportunityId: c.lead, seen: { phoneLast4: c.phone.slice(-4) } },
        ),
      );
    },
  },
  'a missed call': {
    table: 'provider_calls',
    make: (c) => rang(c, 'missed_call'),
  },
  'a call on the lead whose number is no longer theirs': {
    table: 'provider_calls',
    make: async (c) => {
      const { providerCallId } = await rang(c, 'missed_call');
      await written(
        (tx) => tx`update provider_calls set contact_phone_id = null where id = ${providerCallId}`,
      );
    },
  },
  'a call to the company’s menu, which finds no lead': {
    table: 'provider_calls',
    make: (c) => rang(c, 'ivr'),
  },
  'a consumer number and a bill typed in': {
    table: 'lead_qualifications',
    make: (c) =>
      run(exec, setLeadQualification, {
        entityId: 1,
        opportunityId: c.lead,
        facts: { discomConsumerNo: `CN${testPhone()}`, monthlyBillRupees: 2400 },
      }),
  },
  'a sizing': {
    table: 'sizings',
    make: (c) =>
      asMigrator(
        (m) => m`insert into sizings (id, entity_id, opportunity_id, kind, inputs_json, result_json,
                                      in_bounds, reasons_json, engine_version, created_by)
          values (${newId()}, 1, ${c.lead}, 'rooftop', '{}'::jsonb, '{}'::jsonb, true, '[]'::jsonb,
                  'contact', ${exec.id})`,
      ),
  },
  'a tag': {
    table: 'opportunity_tags',
    make: async (c) => {
      const tag = await run(exec, createTag, {
        entityId: 1,
        name: `Contact ${testTag(8)}`,
      });
      await run(exec, tagLead, { entityId: 1, opportunityId: c.lead, tagId: tag.id });
    },
  },
  'a brief before a call': {
    table: 'copilot_notes',
    make: (c) =>
      withRequestContext(agentPrincipal('agent:copilot', 1), {}, (context) =>
        runCommand(
          recordCopilotNote,
          { context, audit, outbox },
          { entityId: 1, opportunityId: c.lead, kind: 'brief', body: 'Asked about a pump.' },
        ),
      ),
  },
  'something said to the voice assistant': {
    table: 'voice_commands',
    make: (c) =>
      written((tx) => {
        const id = newId();
        return tx`insert into voice_commands (id, entity_id, session_id, user_id, group_id, action_type,
                                              input_json, expires_at)
          values (${id}, 1, ${newId()}, ${exec.id}, ${id}, 'crm.task.create',
                  ${tx.json({ entityId: '1', opportunityId: c.lead })}, now() + interval '1 hour')`;
      }),
  },
  'a check-in at their site': {
    table: 'attendance_events',
    make: (c) =>
      written(
        (
          tx,
        ) => tx`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat, lng,
                     accuracy_m, distance_m, within_geofence, needs_review, customer_site_id,
                     selfie_file_id, project_id, created_by)
          values (${newId()}, 1, ${newId()}, 'site_in', now(), 28.0229, 73.3119, 10, 5, true, false,
                  ${c.site}, ${newId()}, ${newId()}, ${exec.id})`,
      ),
  },
  'a message received': {
    table: 'whatsapp_messages',
    make: wrote,
  },
  'a message received in a chat of theirs, whose number is no longer on them': {
    table: 'whatsapp_messages',
    make: async (c) => {
      const { threadId } = await wrote(c);
      await written(
        (tx) =>
          tx`update whatsapp_threads set wa_id = ${`91${testPhone()}`} where id = ${threadId}`,
      );
    },
  },
  'the day of their last message': {
    table: 'whatsapp_threads',
    make: async (c) => {
      const { threadId } = await wrote(c);
      // The platform changed the chat last: its touch is not the contact, the message's day is.
      await written(
        (tx) => tx`update whatsapp_threads set updated_by = ${workers.id} where id = ${threadId}`,
      );
    },
  },
  'a chat a person took over': {
    table: 'whatsapp_threads',
    make: async (c) => {
      const { threadId } = await wrote(c);
      await run(exec, handOffWhatsAppThread, { entityId: 1, threadId, reason: 'request' });
      await written(
        (tx) =>
          tx`update whatsapp_threads set last_inbound_at = '2001-06-01T00:00:00Z' where id = ${threadId}`,
      );
    },
  },
  'a message we sent': {
    table: 'whatsapp_messages',
    make: async (c) => {
      const { threadId } = await wrote(c);
      await written(
        (tx) => tx`update whatsapp_messages set created_at = '2001-06-01T00:00:00Z'
                    where thread_id = ${threadId} and direction = 'inbound'`,
      );
      await run(exec, sendWhatsAppMessage, {
        entityId: 1,
        threadId,
        kind: 'text',
        body: 'The pump is in stock.',
      });
    },
  },
  'a paper uploaded and not filed': { table: 'files', make: upload },
  'a paper filed': { table: 'documents', make: filed },
  'a paper taken off again': {
    table: 'documents',
    make: async (c) => {
      const document = await filed(c);
      await run(exec, unfileDocument, {
        entityId: 1,
        documentId: document.id,
        reason: 'Another customer’s paper',
      });
      await written(
        (tx) =>
          tx`update documents set filed_at = '2001-06-01T00:00:00Z' where id = ${document.id}`,
      );
    },
  },
  // Both belong to a project, whose order keeps the customer anyway.
  'a paper sent by chat': {
    table: 'document_intakes',
    make: (c) => intake(c, { createdAt: 'now' }),
  },
  'a paper sent by chat and passed on by a person': {
    table: 'document_intakes',
    make: (c) => intake(c, { createdAt: 'long ago' }),
  },
  'papers asked for': {
    table: 'document_requests',
    make: (c) =>
      written(
        (tx) => tx`insert into document_requests (id, entity_id, project_id, account_id, step_key,
                     requirement_keys, requested_on, requested_by)
          values (${newId()}, 1, ${newId()}, ${c.account}, 'survey', array['electricity_bill'],
                  current_date, ${exec.id})`,
      ),
  },
  'work in the Agent Inbox about the lead': {
    table: 'inbox_items',
    make: (c) => routed('opportunity', c.lead),
  },
  'work in the Agent Inbox about the customer': {
    table: 'inbox_items',
    make: (c) => routed('account', c.account),
  },
  'an assistant’s step about the lead': {
    table: 'agent_actions',
    make: async (c) => {
      const { threadId } = await wrote(c);
      await proposed(threadId, CONCIERGE_ACTION_TYPES.qualification, 'opportunity', c.lead, {
        opportunityId: c.lead,
        facts: { pumpDepthFt: 180 },
      });
    },
  },
  'an assistant’s draft that names the customer and the chat': {
    table: 'agent_actions',
    make: draft,
  },
  'an assistant’s draft that names a chat of theirs alone': {
    table: 'agent_actions',
    make: async (c) => {
      const threadId = await draft(c);
      await written(
        (tx) => tx`update agent_actions set input_json = input_json - 'accountId'
                    where input_json ->> 'threadId' = ${threadId}`,
      );
    },
  },
  'an assistant’s old draft a person decided on': {
    table: 'agent_actions',
    make: async (c) => {
      const threadId = await draft(c);
      await written(
        (tx) => tx`update agent_actions
                      set autonomy = 'needs_approval', state = 'rejected', decided_by = ${exec.id},
                          decided_at = now(), created_at = '2001-06-01T00:00:00Z'
                    where input_json ->> 'threadId' = ${threadId}`,
      );
    },
  },
  'a duplicate card of theirs a person dismissed': {
    table: 'duplicate_candidates',
    make: (c) => dismissed('customer', c.account, newId()),
  },
  'a duplicate card a person dismissed, theirs on the other side': {
    table: 'duplicate_candidates',
    make: (c) => dismissed('customer', c.account, '00000000-0000-7000-8000-000000000001'),
  },
  'a duplicate card of the lead a person dismissed': {
    table: 'duplicate_candidates',
    make: (c) => dismissed('lead', c.lead, 'ffffffff-ffff-7fff-bfff-ffffffffffff'),
  },
  'a duplicate card a person dismissed, the lead on the other side': {
    table: 'duplicate_candidates',
    make: (c) => dismissed('lead', c.lead, '00000000-0000-7000-8000-000000000002'),
  },
  'a request about their data, answered': {
    table: 'privacy_requests',
    make: (c) => answered({ kind: 'contact', id: c.person }),
  },
  'a request about the lead’s data, answered': {
    table: 'privacy_requests',
    make: (c) => answered({ kind: 'lead', id: c.lead }),
  },
};

let dialled = 0;

/** A call of the customer's to one of a company's lines, as the platform records it. */
const rang = (c: Customer, series: 'missed_call' | 'ivr', entityId = 1) =>
  run<InboundCallRecordDto>(workersOf(entityId), recordInboundCall, {
    entityId,
    series,
    callSid: `contact${newId().replaceAll('-', '')}`,
    from: c.phone,
  });

const routed = (subjectType: string, subjectId: string) =>
  asMigrator(
    (
      m,
    ) => m`insert into inbox_items (id, entity_id, kind, assignee_id, subject_type, subject_id, created_by)
             values (${newId()}, 1, 'routed_work', ${exec.id}, ${subjectType}, ${subjectId}, ${exec.id})`,
  );

const intake = (c: Customer, options: { createdAt: 'now' | 'long ago' }) =>
  written(async (tx) => {
    const id = newId();
    await tx`insert into document_intakes (id, entity_id, request_id, project_id, account_id, thread_id,
                                           message_id, source_file_id, state, sender_is_customer, created_by)
      values (${id}, 1, ${newId()}, ${newId()}, ${c.account}, ${newId()}, ${newId()}, ${newId()},
              'pending', true, ${workers.id})`;
    if (options.createdAt === 'long ago') {
      await tx`update document_intakes
                  set created_at = '2001-06-01T00:00:00Z', state = 'rejected', reject_reason = 'unreadable',
                      decided_by = ${exec.id}, state_changed_at = now()
                where id = ${id}`;
    }
  });

async function answered(subject: { kind: string; id: string }): Promise<void> {
  const requestId = await inHand('grievance', subject);
  await run(exec, answerPrivacyRequest, {
    entityId: 1,
    requestId,
    answer: 'Told them by letter',
  });
}

const leadsOf = async (accountIds: string[]): Promise<string[]> =>
  (
    await asMigrator(
      (m) => m<{ id: string }[]>`
        select id::text as id from opportunities where account_id = any (${accountIds}::uuid[]) order by id`,
    )
  ).map((l) => l.id);

/** Which source of the list the clean-up finds for the customers and leads. */
async function sourceOf(customers: string[], leads: string[]): Promise<string | null> {
  const [row] = await asMigrator(
    (m) => m<{ source: string | null }[]>`
      select coalesce(app.retention_contact(${customers}::uuid[], '{}', now() - make_interval(months => ${MONTHS})),
                      app.retention_contact('{}', ${leads}::uuid[],
                                            now() - make_interval(months => ${MONTHS}))) as source`,
  );
  return row?.source ?? null;
}

describe('whatever they did, or somebody of ours about them, counts as contact', () => {
  it('the cases below are every source on the list, and every one can be moved back', () => {
    const counted = Object.entries(RETENTION_CONTACT)
      .filter(([, entry]) => entry.counts.length > 0)
      .map(([name]) => name)
      .sort();
    expect([...new Set(Object.values(SOURCES).map((s) => s.table))].sort()).toEqual(counted);
    expect(AGED_SOURCES).toEqual(counted);
  });

  it.each(Object.entries(SOURCES))('%s', async (_name, source) => {
    // Never joined.
    const alone = await customer();
    await source.make(alone);
    // Joined into another, which has nothing new itself.
    const [kept, joined] = [await customer(), await customer()];
    await source.make(joined);
    await join(kept.account, joined.account);
    for (const group of [[alone], [kept, joined]]) {
      const ids = group.map((c) => c.account);
      // With a lead the contact itself made, as a missed call may.
      const leads = await leadsOf(ids);
      const lead = group.at(-1)?.lead ?? '';
      await ageBut(source.table, ...ids);
      expect(await sourceOf(ids, leads)).toBe(source.table);
      // The window reads the leads by their own last change, so a new one is not in it at all.
      expect(await windowOf(lead)).toBe(source.table === 'opportunities' ? 'passed by' : 'neither');
      expect(await clean(...leads)).toEqual([]);
      expect((await accounts(...ids)).some((a) => a.anonymised)).toBe(false);
      // It alone kept them: once it is old too, they go.
      await age(...ids);
      expect(await sourceOf(ids, leads)).toBeNull();
      expect(await clean(lead)).toEqual(leads);
      expect((await accounts(...ids)).every((a) => a.anonymised)).toBe(true);
    }
  });
});

/**
 * A number belongs to a person, and several people can have it: a family, two records of one
 * person, a customer of a sister company. Who rang or wrote is then not known, so each of them did.
 */
describe('a call or a message on a number counts for everyone who has it', () => {
  /** Another customer with the same number, unless told otherwise in the first one's company. */
  const alsoHas = async (c: Customer, entityId = 1) => customer({ phone: c.phone, entityId });

  interface Case {
    /** The company rung or written to. */
    to: number;
    /** Who else has the number; the customers of company 1 among them are looked at too. */
    others: (c: Customer) => Promise<Customer[]>;
    /** Whose number a call to the menu names: the first customer's, another's or nobody's. */
    named: 'theirs' | 'another’s' | null;
  }
  const CASES: Record<string, Case> = {
    'two customers of the company, their duplicate card dismissed long ago': {
      to: 1,
      others: async (c) => {
        const other = await alsoHas(c);
        await dismissed('customer', c.account, other.account);
        return [other];
      },
      named: null,
    },
    'two people of the one customer': {
      to: 1,
      others: async (c) => {
        const [person] = [newId()];
        await asMigrator(async (m) => {
          await m`insert into contacts (id, name, created_by) values (${person}, 'Second person', ${exec.id})`;
          await m`insert into account_contacts (account_id, contact_id, role, created_by)
                    values (${c.account}, ${person}, 'other', ${exec.id})`;
          await m`insert into contact_phones (id, contact_id, e164, created_by)
                    values (${newId()}, ${person}, ${c.phone}, ${exec.id})`;
        });
        return [];
      },
      named: null,
    },
    'a person of theirs who was put away': {
      to: 1,
      others: async (c) => {
        await asMigrator((m) => m`update contacts set archived_at = now() where id = ${c.person}`);
        return [];
      },
      named: 'theirs',
    },
    'a customer of a sister company, which was rung or written to': {
      to: SISTER,
      others: async (c) => [await alsoHas(c, SISTER)],
      named: 'another’s',
    },
    'nobody at the sister company rung or written to': {
      to: SISTER,
      others: () => Promise.resolve([]),
      named: null,
    },
  };
  const CONTACTS: Record<string, (c: Customer, entityId: number) => Promise<unknown>> = {
    'a call to the menu': (c, entityId) => rang(c, 'ivr', entityId),
    'a missed call': (c, entityId) => rang(c, 'missed_call', entityId),
    'a message': wrote,
  };

  it.each(
    Object.keys(CASES).flatMap((who) => Object.keys(CONTACTS).map((what) => [who, what] as const)),
  )('%s: %s', async (who, what) => {
    const setting = CASES[who];
    if (!setting) throw new Error(who);
    const c = await customer();
    const group = [c, ...(await setting.others(c))];
    // The same digits without the country's: another number, whose owner did nothing.
    const stranger = await customer({ phone: `+${c.phone.slice(3)}` });
    const ids = [...group, stranger].map((x) => x.account);
    await age(...ids);
    for (const id of ids) expect(await sourceOf([id], await leadsOf([id]))).toBeNull();

    await CONTACTS[what]?.(c, setting.to);
    for (const { account } of group) {
      expect(await sourceOf([account], await leadsOf([account]))).not.toBeNull();
    }
    expect(await sourceOf([stranger.account], [stranger.lead])).toBeNull();
    const leads = await leadsOf(ids);
    expect(await clean(...leads)).toEqual([stranger.lead]);
    expect((await accounts(...ids)).map((a) => a.anonymised)).toEqual([
      ...group.map(() => false),
      true,
    ]);

    // Once the call or the message is as old as the rest, they go.
    await age(...ids);
    await clean(...leads);
    const ours = await asMigrator(
      (m) => m<{ id: string }[]>`select account_id::text as id from account_entities
                                  where entity_id = 1 and account_id = any (${ids}::uuid[])`,
    );
    expect(ours.length).toBeGreaterThan(1);
    expect((await accounts(...ours.map((a) => a.id))).every((a) => a.anonymised)).toBe(true);
  });

  it.each(Object.entries(CASES))(
    'a call to the menu names the one person of the company with the number: %s',
    async (_who, setting) => {
      const c = await customer();
      const group = [c, ...(await setting.others(c))];
      const rowsNow = () =>
        asMigrator(
          (m) => m<Record<string, unknown>[]>`
            select to_jsonb(p) - array['updated_at', 'updated_by'] as row from contact_phones p
             where p.e164 = ${c.phone} order by p.id`,
        );
      const before = await rowsNow();
      const call = await rang(c, 'ivr', setting.to);
      const [row] = await asMigrator(
        (m) => m<{ account_id: string | null; opportunity_id: string | null }[]>`
          select pc.opportunity_id, (select ac.account_id::text from contact_phones p
                    join account_contacts ac on ac.contact_id = p.contact_id
                   where p.id = pc.contact_phone_id) as account_id
            from provider_calls pc where pc.id = ${call.providerCallId}`,
      );
      expect(row).toEqual({
        opportunity_id: null,
        account_id:
          setting.named === null ? null : group.at(setting.named === 'theirs' ? 0 : 1)?.account,
      });
      // The others' numbers keep all they said: only the day of the row is new.
      expect(await rowsNow()).toEqual(before);
    },
  );

  /** Whether each call still has the provider's id of it, and names a number. */
  const idsOf = (...calls: InboundCallRecordDto[]) => {
    const ids = calls.map((x) => x.providerCallId);
    return asMigrator(
      (m) => m<{ sid: boolean; phone: boolean }[]>`
        select provider_call_sid is not null as sid, contact_phone_id is not null as phone
          from provider_calls where id = any (${ids}::uuid[])
         order by array_position(${ids}::uuid[], id)`,
    );
  };

  it('the call’s own id leaves with the customer whose number it names', async () => {
    const [c, other] = [await customer(), await customer()];
    const [theirs, others] = [await rang(c, 'ivr'), await rang(other, 'ivr')];
    await age(c.account);
    expect(await clean(c.lead)).toEqual([c.lead]);
    expect(await idsOf(theirs, others)).toEqual([
      { sid: false, phone: false },
      { sid: true, phone: true },
    ]);
  });

  it('and with the person erased by their own request, whose customer goes or stays', async () => {
    const [c, other] = [await customer(), await customer({ gstin: false })];
    // Somebody else of a customer that stays, who asks too.
    const second = { ...other, person: newId(), phone: `+91${testPhone()}` };
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into contacts (id, name, created_by)
                 values (${second.person}, ${`Person ${testTag(10)}`}, ${exec.id})`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
                 values (${other.account}, ${second.person}, 'family', ${exec.id})`;
        await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
                 values (${newId()}, ${second.person}, ${second.phone}, true, ${exec.id})`;
      }),
    );
    const calls = [await rang(c, 'ivr'), await rang(second, 'ivr'), await rang(other, 'ivr')];
    expect(await idsOf(...calls)).toEqual(calls.map(() => ({ sid: true, phone: true })));
    await erase({ kind: 'lead', id: c.lead });
    await erase({ kind: 'contact', id: second.person }, 'keep');
    expect(await idsOf(...calls)).toEqual([
      { sid: false, phone: false },
      { sid: false, phone: false },
      { sid: true, phone: true },
    ]);
  });

  it('but stays, naming nobody, when somebody else still has the erased person’s number', async () => {
    const c = await customer();
    const sister = await alsoHas(c, SISTER);
    const [ours, theirs] = [await rang(c, 'ivr'), await rang(sister, 'ivr', SISTER)];
    await erase({ kind: 'lead', id: c.lead });
    expect(await idsOf(ours, theirs)).toEqual([
      { sid: true, phone: false },
      { sid: true, phone: true },
    ]);
  });

  it('a call being recorded as the person is erased goes too', async () => {
    const c = await customer();
    const requestId = await inHand('erasure', { kind: 'lead', id: c.lead });
    const seen = await seenNow(requestId);
    const callSid = `contact${newId().replaceAll('-', '')}`;
    let erased: Promise<unknown> = Promise.resolve();
    const call = await asPrincipal(workersOf(1), async (context) => {
      const recorded = await runCommand(
        recordInboundCall,
        { context, audit, outbox },
        { entityId: 1, series: 'ivr', callSid, from: c.phone },
      );
      erased = eraseSeen(requestId, seen);
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      return recorded;
    });
    await erased;
    expect(await idsOf(call)).toEqual([{ sid: false, phone: false }]);
  });
});
