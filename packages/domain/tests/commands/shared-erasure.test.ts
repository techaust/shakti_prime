import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type NoticeBatchDto,
  type Principal,
  type PrivacyItemDto,
  type RoleKey,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  PIPELINE_SEED,
  principalFor,
  stageId,
  testPhone,
  testTag,
  tierId,
  whatsappChannel,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { addNote, updateAccount, upsertSite } from '../../src/commands/crm/customer';
import { scanNotices } from '../../src/commands/notifications/notify';
import { privacyExportRecords } from '../../src/commands/privacy/export';
import {
  answerPrivacyRequest,
  choosePrivacyItem,
  exportPrivacyRequest,
  logPrivacyRequest,
  privacyRequestDueOn,
  refusePrivacyRequest,
  startPrivacyRequest,
} from '../../src/commands/privacy/requests';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { loadAccount360 } from '../../src/queries/crm/customers';
import { listPrivacyItems } from '../../src/queries/privacy/items';
import {
  getPrivacyRequest,
  leadHasSeveralPeople,
  listPrivacyRequests,
} from '../../src/queries/privacy/privacy';
import {
  accounts,
  choose,
  claimOf,
  customer,
  erase,
  eraseNow,
  eraseSeen,
  erasureExecutive,
  inHand,
  itemsOf,
  join,
  onePerson,
  pageOf,
  placesOf,
  reasonOf,
  rowsOf,
  run,
  seenNow,
  seenOf,
  undo,
  valuesOf,
  type Customer,
} from './erasure-support';
import { arrives, nameOf } from './lead-person-support';

/**
 * One person erased from a customer others share (docs/runs/phase7/fu-erase-own.md): what the data
 * shows to be theirs goes, what it shows to be somebody else's is untouched, and what it cannot
 * tell is asked. Each case reads the database back as its owner: every text, list and json column
 * for the asker's values, and the other person's rows whole.
 */

afterAll(closeDb);
vi.setConfig({ testTimeout: 60_000 });

const ENTITY = 1;
let exec: Principal;
let workers: Principal;
let channel: string;
const priceList = newId();

beforeAll(async () => {
  exec = await erasureExecutive();
  workers = await createTestPrincipal('system:workers', [1]);
  channel = (await whatsappChannel(ENTITY)).channelId;
  await asMigrator(
    (m) => m`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
      values (${priceList}, ${tierId('dealer')}, 1, ${200000 + (Date.now() % 800000)}, '2090-01-01', now())`,
  );
});

interface Someone {
  person: string;
  name: string;
  phone: string;
  phoneId: string;
}

/** A person typed onto a customer that is there already, in a step of their own. */
async function addPerson(
  account: string,
  options: { name?: string; phone?: string } = {},
): Promise<Someone> {
  const p: Someone = {
    person: newId(),
    name: options.name ?? `Person ${testTag(10)}`,
    phone: options.phone ?? `+91${testPhone()}`,
    phoneId: newId(),
  };
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into contacts (id, name, created_by) values (${p.person}, ${p.name}, ${exec.id})`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by)
        values (${account}, ${p.person}, 'family', ${exec.id})`;
      await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
        values (${p.phoneId}, ${p.person}, ${p.phone}, true, ${exec.id})`;
    }),
  );
  return p;
}

const someone = async (c: Customer): Promise<Someone> => {
  const [phone] = await asMigrator(
    (m) => m<{ id: string }[]>`select id from contact_phones where contact_id = ${c.person}`,
  );
  return { person: c.person, name: c.personName, phone: c.phone, phoneId: phone?.id ?? '' };
};

/** A lead of the customer, which names the person who asked when one is given. */
async function lead(
  account: string,
  site: string | null = null,
  person: string | null = null,
): Promise<string> {
  const id = newId();
  await asMigrator(
    (
      m,
    ) => m`insert into opportunities (id, entity_id, account_id, site_id, contact_id, pipeline_id, stage_id, created_by)
      values (${id}, 1, ${account}, ${site}, ${person}, ${PIPELINE_SEED[0]?.id ?? ''}, ${stageId(1, 1)}, ${exec.id})`,
  );
  return id;
}

/** An enquiry added to an open lead, with who asked again when that is known. */
async function askedAgain(account: string, leadId: string, person: string | null): Promise<void> {
  await asMigrator(
    (
      m,
    ) => m`insert into activities (id, entity_id, account_id, opportunity_id, type, actor_principal_id, payload_json)
      values (${newId()}, 1, ${account}, ${leadId}, 'enquiry_repeated', ${exec.id},
              ${m.json({ channel: 'walk_in', ...(person === null ? {} : { contactId: person }) })})`,
  );
}

async function note(account: string, body: string, leadId: string | null = null): Promise<string> {
  const id = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into activities (id, entity_id, account_id, opportunity_id, type, actor_principal_id, body)
        values (${id}, 1, ${account}, ${leadId}, 'note', ${exec.id}, ${body})`;
      await tx`insert into audit_logs (id, entity_id, actor_principal_id, actor_kind, command,
                                       aggregate_type, aggregate_id, outcome, input_json)
        values (${newId()}, 1, ${exec.id}, 'user', 'crm.note.add', 'account', ${account}, 'ok',
                ${tx.json({ accountId: account, body })})`;
    }),
  );
  return id;
}

async function task(account: string, title: string, leadId: string | null): Promise<string> {
  const id = newId();
  await asMigrator(
    (
      m,
    ) => m`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, kind, title, due_at, created_by)
      values (${id}, 1, ${leadId}, ${account}, ${exec.id}, 'follow_up', ${title}, now(), ${exec.id})`,
  );
  return id;
}

async function file(
  purpose: string,
  name: string,
  account: string | null = null,
  by: string = exec.id,
): Promise<string> {
  const id = newId();
  await asMigrator(
    (
      m,
    ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status,
                                account_id, created_by)
      values (${id}, 1, ${purpose}, 'local', ${`1/${purpose}/${id}`}, ${name}, 'application/pdf', 10,
              ${'e'.repeat(64)}, 'ready', ${account}, ${by})`,
  );
  return id;
}

/** A paper filed for the customer, with an identity paper's last four digits. */
async function paper(
  account: string,
  name: string,
  last4: string,
  project: string | null = null,
): Promise<{ id: string; file: string }> {
  const fileId = await file('customer_document', name, account);
  const id = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into documents (id, entity_id, account_id, project_id, kind, file_id, sensitive, filed_by_kind, filed_by)
        values (${id}, 1, ${account}, ${project}, 'identity_proof', ${fileId}, true, 'person', ${exec.id})`;
      await tx`insert into identity_documents (id, entity_id, account_id, document_id, kind, last4,
                                               masked_file_id, created_by)
        values (${newId()}, 1, ${account}, ${id}, 'aadhaar', ${last4}, ${fileId}, ${exec.id})`;
    }),
  );
  return { id, file: fileId };
}

/** A chat on the person's number, with one message of theirs and a photo. */
async function chat(
  account: string,
  who: Omit<Someone, 'phoneId'> & { phoneId: string | null },
  text: string,
  leadId: string | null = null,
): Promise<{ id: string; file: string }> {
  const media = await file('whatsapp_media', 'photo.jpg');
  const id = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id, contact_phone_id,
                                             opportunity_id, last_inbound_at, created_by)
        values (${id}, 1, ${channel}, ${who.phone.slice(1)}, ${account}, ${who.phoneId}, ${leadId}, now(), ${exec.id})`;
      await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, provider_message_id,
                                              body_masked, file_id)
        values (${newId()}, 1, ${id}, 'inbound', 'media', ${`wamid.shared.${id}`}, ${text}, ${media})`;
    }),
  );
  return { id, file: media };
}

/** A recorded call about a lead to a number, logged by its caller, with what the Co-pilot wrote. */
async function call(
  leadId: string,
  phoneId: string | null,
  words: string,
): Promise<{ id: string; file: string }> {
  const recording = await file('call_recording', 'call.mp3');
  const [id, logged] = [newId(), newId()];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into calls (id, entity_id, opportunity_id, caller_id, direction, number_series,
                                  disposition_id, attempt_no, started_at, duration_s)
        select ${logged}, 1, ${leadId}, ${exec.id}, 'outbound', '140', d.id, 1, now(), 30
          from call_dispositions d where d.entity_id is null or d.entity_id = 1 order by d.id limit 1`;
      await tx`insert into provider_calls (id, entity_id, opportunity_id, contact_phone_id, caller_id, direction,
                                           series, purpose, provider_call_sid, status, started_at, ended_at,
                                           duration_s, recording_file_id, call_id)
        values (${id}, 1, ${leadId}, ${phoneId}, ${exec.id}, 'outbound', '140', 'promotional', ${`sid-${id}`},
                'completed', now(), now(), 30, ${recording}, ${logged})`;
      await tx`insert into copilot_notes (id, entity_id, opportunity_id, provider_call_id, kind, body, created_by)
        values (${newId()}, 1, ${leadId}, ${id}, 'call_summary', ${words}, ${exec.id})`;
    }),
  );
  return { id, file: recording };
}

/** What an assistant wrote about a lead: a trace of a run, and a spoken request waiting. */
async function assistantOn(
  leadId: string,
  words: string,
): Promise<{ trace: string; spoken: string }> {
  const [trace, spoken, session, agentRun] = [newId(), newId(), newId(), newId()];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, request_id)
        values (${agentRun}, 1, 'agent:copilot', ${exec.id}, 'shared fixture', 'crm.task.create', 'proposed', 'shared')`;
      await tx`insert into agent_run_traces (id, entity_id, run_id, agent, subject_type, subject_id, calls_json)
        values (${trace}, 1, ${agentRun}, 'agent:copilot', 'opportunity', ${leadId}, ${tx.json([{ prompt: words }])})`;
      await tx`insert into principals (id, kind, display_name, created_by)
        values (${session}, 'voice_session', 'shared voice', ${exec.id})`;
      await tx`insert into voice_sessions (id, user_id, entity_id, entity_ids, mode, consent_recording, max_minutes)
        values (${session}, ${exec.id}, 1, ${[1]}::smallint[], 'ask', false, 15)`;
      await tx`insert into voice_commands (id, entity_id, session_id, user_id, group_id, action_type, input_json,
                                           expires_at)
        values (${spoken}, 1, ${session}, ${exec.id}, ${spoken}, 'crm.task.create',
                ${tx.json({ entityId: '1', opportunityId: leadId, title: words })}, now() + interval '1 hour')`;
    }),
  );
  return { trace, spoken };
}

/** An order from a quote with its printed and signed copy. */
async function order(
  account: string,
  leadId: string,
  site: string | null,
  state: 'draft' | 'confirmed' = 'confirmed',
): Promise<{ id: string; no: string; quote: string; files: string[] }> {
  const files = [
    await file('quote_pdf', 'Quote.pdf'),
    await file('signed_quote', 'Signed quote.pdf'),
  ];
  const [id, quote] = [newId(), newId()];
  const no = `SE/${id}`;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, site_id, tier_id,
                                   price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, state,
                                   accepted_via, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total,
                                   pdf_file_id, signed_file_id, created_by)
        values (${quote}, 1, ${`SEQ/${quote}`}, '2098-99', ${leadId}, ${account}, ${site}, ${tierId('dealer')},
                ${priceList}, 'none', '08', 'intra', now() + interval '15 days', 'accepted', 'signed_upload',
                1000, 90, 90, 0, 180, 0, 1180, ${files[0] ?? ''}, ${files[1] ?? ''}, ${exec.id})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, site_id,
                                         tier_id, price_list_id, place_of_supply_state, supply_kind, state,
                                         confirmed_at, confirmed_by, subtotal, cgst, sgst, igst, tax_total,
                                         round_off, grand_total, created_by)
        values (${id}, 1, ${no}, '2098-99', ${quote}, ${leadId}, ${account}, ${site}, ${tierId('dealer')},
                ${priceList}, '08', 'intra', ${state}, ${state === 'draft' ? null : new Date()},
                ${state === 'draft' ? null : exec.id}, 1000, 90, 90, 0, 180, 0, 1180, ${exec.id})`;
    }),
  );
  return { id, no, quote, files };
}

const setOrder = (id: string, state: 'cancelled' | 'dispatched') =>
  asMigrator((m) =>
    state === 'cancelled'
      ? m`update sales_orders set state = 'cancelled', cancel_reason = 'Not needed', updated_by = ${exec.id}
           where id = ${id}`
      : m`update sales_orders set state = 'dispatched', updated_by = ${exec.id} where id = ${id}`,
  );

/** A place typed for the customer in a step of its own. */
async function siteOf(account: string, address: string): Promise<string> {
  const id = newId();
  await asMigrator(
    (m) => m`insert into customer_sites (id, account_id, type, address, created_by)
      values (${id}, ${account}, 'borewell', ${address}, ${exec.id})`,
  );
  return id;
}

/** A name signed for a project's step. */
async function sign(project: string, signer: string): Promise<void> {
  const image = await file('signature', 'signature.png');
  const step = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into project_milestones (id, entity_id, project_id, position, key, state)
        select ${step}, 1, ${project}, count(*) + 1, 'step_' || (count(*) + 1), 'open'
          from project_milestones where project_id = ${project}`;
      await tx`insert into project_signatures (id, entity_id, project_id, milestone_id, file_id, signer_name, recorded_by)
        values (${newId()}, 1, ${project}, ${step}, ${image}, ${signer}, ${exec.id})`;
    }),
  );
}

/** The project of an order, signed for by someone. */
async function signedProject(account: string, orderId: string, signer: string): Promise<string> {
  const id = newId();
  await asMigrator(
    (
      m,
    ) => m`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme, flow, created_by)
      values (${id}, 1, ${`SEP/${id}`}, '2098-99', ${orderId}, ${account}, 'farmer_pumps', 'none', 'standard', ${exec.id})`,
  );
  await sign(id, signer);
  return id;
}

/** An identity paper a chat brought for a project's step, filed. */
async function sentPaper(project: string, account: string, threadId: string, last4: string) {
  const filed = await paper(account, 'card.jpg', last4, project);
  const source = await file('whatsapp_media', 'card.jpg');
  const request = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into document_requests (id, entity_id, project_id, account_id, step_key,
                                              requirement_keys, requested_on, requested_by)
        values (${request}, 1, ${project}, ${account}, 'survey', array['identity_proof'], current_date, ${exec.id})`;
      await tx`insert into document_intakes (id, entity_id, request_id, project_id, account_id, thread_id,
                                             message_id, source_file_id, state, sender_is_customer, scan_clean,
                                             masked_file_id, sensitive, classified_at, document_id, created_by)
        values (${newId()}, 1, ${request}, ${project}, ${account}, ${threadId}, ${newId()}, ${source}, 'ready',
                true, true, ${filed.file}, true, now(), ${filed.id}, ${exec.id})`;
    }),
  );
}

/** What the person's own copy holds. */
async function copyOf(subject: { kind: string; id: string }) {
  const requestId = await inHand('access', subject);
  const asked = await run<{ fileId: string }>(exec, exportPrivacyRequest, {
    entityId: 1,
    requestId,
  });
  const records = await asPrincipal(workers, ({ tx }) =>
    privacyExportRecords({ tx }, 1, requestId, asked.fileId),
  );
  return records ?? {};
}

/** The case's page as the Executive reads it. */
const caseOf = (requestId: string) =>
  asPrincipal(exec, (ctx) => getPrivacyRequest(ctx, { entityId: 1, requestId }));

/** Which of these files are gone, with their bytes due for the worker. */
async function gone(ids: readonly string[]): Promise<string[]> {
  return (
    await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from files where id = any (${[...ids]}::uuid[]) and deleted_at is not null
           and bytes_pending and name = 'Erased file'`,
    )
  ).map((r) => r.id);
}

/** The person's own values: what a search for them would be made with. */
const theirValues = (p: Someone) => [
  p.name,
  p.name.toLowerCase().replace(/[^a-z0-9]+/g, ''),
  p.phone.slice(-10),
  Array.from(p.phone.slice(-10)).reverse().join(''),
];

const contact = (id: string) => ({ kind: 'contact', id });
const lines = (items: readonly PrivacyItemDto[]) =>
  items.map((i) => `${i.kind}:${i.recordId}`).sort();

/** A customer first typed for one person, with another added later, and records of both. */
async function family() {
  const first = await customer();
  const asks = await someone(first);
  const stays = await addPerson(first.account);
  const theirLead = await lead(first.account);
  const mark = testTag(10);
  const words = `Gate is on the left ${testTag(10)}`;
  return {
    words,
    first,
    asks,
    stays,
    theirLead,
    mark,
    // Shown to be the asker's: on their number, or on the enquiry made with them.
    own: {
      chat: await chat(first.account, asks, `My roof ${mark}`),
      call: await call(first.lead, asks.phoneId, `Wants a pump ${mark}`),
      note: await note(first.account, `Asked for a loan ${mark}`, first.lead),
      task: await task(first.account, `Call back ${mark}`, first.lead),
      assistant: await assistantOn(first.lead, `Lead words ${mark}`),
    },
    // Shown to be the other person's: on their number.
    other: {
      chat: await chat(first.account, stays, `Her message ${testTag(10)}`),
      call: await call(theirLead, stays.phoneId, 'Her call'),
      assistant: await assistantOn(theirLead, 'Her lead'),
    },
    // Nothing shows whose.
    free: {
      note: await note(first.account, words),
      task: await task(first.account, 'Send the brochure', theirLead),
      paper: await paper(first.account, 'bill.pdf', '4321'),
      upload: await file('customer_document', 'scan.pdf', first.account),
      call: await call(theirLead, null, 'Someone asked the price'),
    },
  };
}

describe('two people typed on one customer', () => {
  const theirs = async (f: Awaited<ReturnType<typeof family>>) => [
    await rowsOf('contacts', 'id', f.stays.person),
    await rowsOf('contact_phones', 'contact_id', f.stays.person),
    await rowsOf('account_contacts', 'contact_id', f.stays.person),
    await rowsOf('opportunities', 'id', f.theirLead),
    await rowsOf('whatsapp_threads', 'id', f.other.chat.id),
    await rowsOf('whatsapp_messages', 'thread_id', f.other.chat.id),
    await rowsOf('provider_calls', 'id', f.other.call.id),
    await rowsOf('copilot_notes', 'provider_call_id', f.other.call.id),
    await rowsOf('agent_run_traces', 'id', f.other.assistant.trace),
    await rowsOf('voice_commands', 'id', f.other.assistant.spoken),
    await rowsOf('files', 'id', f.other.chat.file),
    await rowsOf('files', 'id', f.other.call.file),
  ];

  it('erases nothing until each record nothing shows whose it is has a choice', async () => {
    const f = await family();
    const requestId = await inHand('erasure', contact(f.asks.person));
    const items = await itemsOf(requestId);
    expect(lines(items)).toEqual(
      [
        // Its GSTIN may be the asker's, whatever the customer is called.
        `customer:${f.first.account}`,
        `lead:${f.theirLead}`,
        `note:${f.free.note}`,
        `task:${f.free.task}`,
        `document:${f.free.paper.id}`,
        `upload:${f.free.upload}`,
        `call:${f.free.call.id}`,
      ].sort(),
    );
    expect(items.find((i) => i.kind === 'note')).toMatchObject({
      text: f.words,
      closed: null,
      namesAsker: false,
      choice: null,
      entityId: 1,
    });
    const whole = () => placesOf(theirValues(f.asks));
    const before = await whole();
    expect(await reasonOf(eraseNow(requestId))).toBe('privacy_erasure_choices_missing');
    // All but one chosen is still not all.
    const [last, ...others] = items;
    if (last === undefined) throw new Error('nothing was asked');
    let left = items.length;
    for (const item of others) {
      left -= 1;
      expect((await choose(requestId, item, 'keep')).left).toBe(left);
    }
    expect(await reasonOf(eraseNow(requestId))).toBe('privacy_erasure_choices_missing');
    expect(await whole()).toEqual(before);
    expect(await gone([f.own.chat.file, f.own.call.file])).toEqual([]);
    expect((await choose(requestId, last, 'keep')).left).toBe(0);
    await eraseNow(requestId);
    expect(await whole()).toEqual([]);
    // Off the customer the asker is on nobody's list, and the case still says they are erased.
    expect((await caseOf(requestId)).subject.name).toBe('');
  });

  it('takes what is the asker’s, keeps what may be another’s, and tells it by kind', async () => {
    const f = await family();
    const before = await theirs(f);
    const answer = await erase(contact(f.asks.person), 'keep');
    expect(await placesOf([...theirValues(f.asks), f.mark])).toEqual([]);
    expect((await gone([f.own.chat.file, f.own.call.file])).sort()).toEqual(
      [f.own.chat.file, f.own.call.file].sort(),
    );
    expect(await rowsOf('agent_run_traces', 'id', f.own.assistant.trace)).toEqual([]);
    expect(await rowsOf('voice_commands', 'id', f.own.assistant.spoken)).toEqual([]);
    expect(answer.erased).toMatchObject({
      people: 1,
      phones: 1,
      leads: 1,
      sites: 1,
      notes: 1,
      messages: 1,
    });
    // The other person loses nothing, and what was kept is as it was.
    expect(await theirs(f)).toEqual(before);
    expect(await rowsOf('activities', 'id', f.free.note)).toHaveLength(1);
    expect(await rowsOf('documents', 'id', f.free.paper.id)).toHaveLength(1);
    expect(await gone([f.free.paper.file, f.free.upload, f.free.call.file])).toEqual([]);
    for (const record of [
      'customer',
      'leads',
      'notes',
      'tasks',
      'documents',
      'uploads',
      'calls',
    ] as const) {
      expect(answer.kept).toContainEqual({ record, count: 1, reason: 'may_be_others' });
    }
    expect(answer.kept).toContainEqual({
      record: 'shared_customer',
      count: 1,
      reason: 'other_people',
    });
  });

  it('erases what was chosen, and still nothing that is shown to be another’s', async () => {
    const f = await family();
    const before = (await theirs(f)).filter((_, i) => i !== 3);
    const answer = await erase(contact(f.asks.person), (i) =>
      i.kind === 'lead' ? 'keep' : 'erase',
    );
    expect(await rowsOf('activities', 'id', f.free.note)).toEqual([]);
    expect(await rowsOf('documents', 'id', f.free.paper.id)).toEqual([]);
    expect(await rowsOf('identity_documents', 'document_id', f.free.paper.id)).toEqual([]);
    expect((await gone([f.free.paper.file, f.free.upload, f.free.call.file])).length).toBe(3);
    expect(await placesOf([f.words])).toEqual([]);
    expect((await theirs(f)).filter((_, i) => i !== 3)).toEqual(before);
    expect(answer.kept).toContainEqual({ record: 'leads', count: 1, reason: 'may_be_others' });
    expect(answer.kept.filter((k) => k.reason === 'may_be_others')).toHaveLength(1);
  });

  it('asks about the asker’s own when its words name somebody else', async () => {
    const f = await family();
    const about = await note(f.first.account, `${f.stays.name} pays for this`, f.first.lead);
    const sign = await note(f.first.account, `${f.asks.name} will send papers`);
    const requestId = await inHand('erasure', contact(f.asks.person));
    const items = await itemsOf(requestId);
    expect(items.find((i) => i.recordId === about)).toMatchObject({ namesAsker: false });
    expect(items.find((i) => i.recordId === sign)).toMatchObject({ namesAsker: true });
  });

  it('asks about the customer’s name when it is the asker’s, and calls it by who stays', async () => {
    const named = testTag(10);
    const first = await customer({ personName: `Ramesh ${named}` });
    await asMigrator(
      (m) =>
        m`update accounts set name = ${`Ramesh ${named} and family`} where id = ${first.account}`,
    );
    const asks = await someone(first);
    const stays = await addPerson(first.account);
    const answer = await erase(contact(asks.person), 'erase');
    expect(answer.asked).toMatchObject([
      { kind: 'customer', recordId: first.account, namesAsker: true },
    ]);
    expect(await accounts(first.account)).toMatchObject([
      { name: stays.name, gstin: null, archived: false, anonymised: false },
    ]);
    expect(await placesOf([...theirValues(asks), first.gstin])).toEqual([]);
  });

  it('empties a refused try too, when its words name the asker, and no other of the customer', async () => {
    const f = await family();
    const [named, other] = [newId(), newId()];
    await asMigrator(async (m) => {
      for (const [id, body] of [
        [named, `${f.asks.name} wants it changed`],
        [other, 'Wants it changed'],
      ] as const)
        await m`insert into audit_logs (id, entity_id, actor_principal_id, actor_kind, command,
                                        aggregate_type, aggregate_id, outcome, error_code, input_json)
          values (${id}, 1, ${exec.id}, 'user', 'crm.note.add', 'account', ${f.first.account}, 'failed',
                  'conflict', ${m.json({ accountId: f.first.account, body })})`;
    });
    const before = await rowsOf('audit_logs', 'id', other);
    await erase(contact(f.asks.person), 'keep');
    expect(await rowsOf('audit_logs', 'id', named)).toMatchObject([
      { row: { outcome: 'failed', input_json: { accountId: f.first.account, body: 'removed' } } },
    ]);
    expect(await rowsOf('audit_logs', 'id', other)).toEqual(before);
  });

  it('never blanks a row for a name or a number both of them have', async () => {
    const same = `Ram Lal ${testTag(10)}`;
    const first = await customer({ personName: same });
    const stays = await addPerson(first.account, { name: same });
    const row = newId();
    await asMigrator(
      (m) => m`insert into audit_logs (id, entity_id, actor_principal_id, actor_kind, command,
                                       aggregate_type, aggregate_id, outcome, input_json)
        values (${row}, 1, ${exec.id}, 'user', 'crm.contact.add', 'account', ${first.account}, 'ok',
                ${m.json({ accountId: first.account, name: same, phone: stays.phone })})`,
    );
    const before = await rowsOf('audit_logs', 'id', row);
    await erase(contact(first.person), 'keep');
    expect(await rowsOf('audit_logs', 'id', row)).toEqual(before);
    expect(await rowsOf('contacts', 'id', stays.person)).toMatchObject([{ row: { name: same } }]);
  });
});

describe('a lead that names the person who asked', () => {
  /** Two people typed onto one customer, a lead of each made later, in steps of their own. */
  async function eachWithALead() {
    const first = await customer();
    const [one, two] = [await someone(first), await addPerson(first.account)];
    return {
      first,
      one: { ...one, lead: await lead(first.account, null, one.person) },
      two: { ...two, lead: await lead(first.account, null, two.person) },
    };
  }
  const state = async (id: string) => {
    const [row] = await asMigrator(
      (m) => m<{ erased: boolean; person: string | null }[]>`
        select anonymised_at is not null as erased, contact_id as person
          from opportunities where id = ${id}`,
    );
    return row;
  };
  const askedLeads = async (person: string) =>
    lines(await itemsOf(await inHand('erasure', contact(person)))).filter((l) =>
      l.startsWith('lead:'),
    );

  it.each(['one', 'two'] as const)(
    'goes with them and with nobody else, when the asker is person %s',
    async (who) => {
      const f = await eachWithALead();
      const [asks, stays] = who === 'one' ? [f.one, f.two] : [f.two, f.one];
      const before = await rowsOf('opportunities', 'id', stays.lead);
      const answer = await erase(contact(asks.person), 'keep');
      expect(lines(answer.asked).filter((l) => l.startsWith('lead:'))).toEqual([]);
      expect(await rowsOf('opportunities', 'id', stays.lead)).toEqual(before);
      // An erased lead keeps the link, so that a later request reads it as somebody else's.
      expect(await state(asks.lead)).toEqual({ erased: true, person: asks.person });
      const next = await erase(contact(stays.person), 'keep');
      expect(lines(next.asked).filter((l) => l.startsWith('lead:'))).toEqual([]);
      expect(await state(stays.lead)).toEqual({ erased: true, person: stays.person });
      expect(await placesOf([...theirValues(asks), ...theirValues(stays)])).toEqual([]);
    },
  );

  it('leaves fewer questions about an ordinary customer: 6 where it would be 8', async () => {
    /** An enquiry made after the customer was, with its place, on a farm of two of one family. */
    const questions = async (named: boolean) => {
      const [family, his, hers] = [testTag(8), `Ram${testTag(6)}`, `Sun${testTag(6)}`];
      const c = await customer({ personName: `${his} ${family}` });
      await addPerson(c.account, { name: `${hers} ${family}` });
      const place = newId();
      await asMigrator(
        (m) => m`insert into customer_sites (id, account_id, type, village, created_by)
          values (${place}, ${c.account}, 'borewell', 'By the canal', ${exec.id})`,
      );
      const enquiry = await lead(c.account, place, named ? c.person : null);
      await note(c.account, 'Wants it by Monday', enquiry);
      await note(c.account, `Give the keys to ${hers}ji`, enquiry);
      await task(c.account, `Call ${hers}`, enquiry);
      await note(c.account, 'Gate is on the left');
      await note(c.account, `${his} came by`);
      return (await itemsOf(await inHand('erasure', contact(c.person)))).map((i) => i.kind).sort();
    };
    expect(await questions(false)).toEqual(
      ['customer', 'lead', 'note', 'note', 'note', 'note', 'site', 'task'].sort(),
    );
    // The lead is theirs, with what does not name somebody else; its place may be the family's.
    expect(await questions(true)).toEqual(
      ['customer', 'note', 'note', 'note', 'site', 'task'].sort(),
    );
  });

  it('is theirs whoever was saved in the same step, and whosever customer it came from', async () => {
    const f = await eachWithALead();
    // Made in the step that saved the first person, for the second.
    await asMigrator(
      (m) => m`update opportunities set contact_id = ${f.two.person} where id = ${f.first.lead}`,
    );
    expect(await askedLeads(f.one.person)).toEqual([]);
    await erase(contact(f.one.person), 'keep');
    expect(await state(f.first.lead)).toEqual({ erased: false, person: f.two.person });

    const [kept, joined] = [await customer(), await customer()];
    const visitor = await addPerson(joined.account);
    await asMigrator((m) => m`delete from account_contacts where contact_id = ${visitor.person}`);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into account_contacts (account_id, contact_id, role, created_by, created_at)
          values (${joined.account}, ${visitor.person}, 'family', ${exec.id}, now() + interval '1 hour')`;
        await tx`update opportunities set contact_id = ${visitor.person} where id = ${joined.lead}`;
      }),
    );
    await join(kept.account, joined.account);
    await erase(contact(joined.person), 'keep');
    expect(await state(joined.lead)).toEqual({ erased: false, person: visitor.person });
  });

  it('is asked about for a chat or a call of another only when it names nobody', async () => {
    const f = await eachWithALead();
    const nobodys = await lead(f.first.account);
    for (const id of [f.one.lead, f.first.lead, nobodys]) {
      await call(id, f.two.phoneId, 'Her call');
    }
    await chat(f.first.account, f.two, 'Her message', f.one.lead);
    // The first lead was saved in one step with the first person, and names nobody.
    expect(await askedLeads(f.one.person)).toEqual(
      [`lead:${f.first.lead}`, `lead:${nobodys}`].sort(),
    );
    expect(await askedLeads(f.two.person)).toEqual(
      [`lead:${f.first.lead}`, `lead:${nobodys}`].sort(),
    );
  });

  it('is asked about when another person asked again on it, and by nobody else’s asking', async () => {
    const f = await eachWithALead();
    await askedAgain(f.first.account, f.one.lead, f.one.person);
    await askedAgain(f.first.account, f.one.lead, null);
    await askedAgain(f.first.account, f.two.lead, f.one.person);
    // Empty itself, and made in the step that saved the first person.
    await askedAgain(f.first.account, f.first.lead, f.two.person);
    // The second's own is asked about at the second's erasure alone: at the first's it stays.
    expect(await askedLeads(f.one.person)).toEqual([`lead:${f.first.lead}`]);
    expect(await askedLeads(f.two.person)).toEqual(
      [`lead:${f.two.lead}`, `lead:${f.first.lead}`].sort(),
    );
    // Someone erased before is somebody else too.
    const g = await eachWithALead();
    // A third person, or the customer would be the second's alone and go whole.
    await addPerson(g.first.account);
    await askedAgain(g.first.account, g.two.lead, g.one.person);
    await erase(contact(g.one.person), 'keep');
    expect(await askedLeads(g.two.person)).toEqual([`lead:${g.two.lead}`]);
  });

  it('that stays by choice names nobody, and one of somebody who stays is not offered at all', async () => {
    const f = await eachWithALead();
    await askedAgain(f.first.account, f.one.lead, f.two.person);
    await askedAgain(f.first.account, f.two.lead, f.one.person);
    const { asked } = await erase(contact(f.one.person), (i) =>
      i.recordId === f.one.lead ? 'keep' : 'erase',
    );
    expect(asked.map((i) => i.recordId)).not.toContain(f.two.lead);
    expect(await state(f.one.lead)).toEqual({ erased: false, person: null });
    expect(await state(f.two.lead)).toEqual({ erased: false, person: f.two.person });
    expect(await placesOf(theirValues(f.one))).toEqual([]);
  });

  it('is in its own person’s copy, and in no other’s', async () => {
    const f = await eachWithALead();
    const [one, two] = [await copyOf(contact(f.one.person)), await copyOf(contact(f.two.person))];
    // The lead saved with the first person, and their own.
    expect(one.leads).toHaveLength(2);
    expect(two.leads).toHaveLength(1);
    for (const value of theirValues(f.two)) expect(JSON.stringify(one)).not.toContain(value);
    for (const value of theirValues(f.one)) expect(JSON.stringify(two)).not.toContain(value);
  });
});

describe('the last question before an erasure', () => {
  /** Two notes to choose about, each with a choice, and what the question then shows. */
  async function asked() {
    const first = await customer({ gstin: false });
    await addPerson(first.account);
    const notes = [
      await note(first.account, 'Gate is on the left'),
      await note(first.account, 'Rings after six'),
    ] as const;
    const requestId = await inHand('erasure', contact(first.person));
    const pick = async (at: 0 | 1, choice: 'erase' | 'keep') => {
      const item = (await itemsOf(requestId)).find((i) => i.recordId === notes[at]);
      if (item === undefined) throw new Error('the note was not asked about');
      await choose(requestId, item, choice);
    };
    await pick(0, 'keep');
    await pick(1, 'erase');
    const left = async () =>
      (await Promise.all(notes.map((id) => rowsOf('activities', 'id', id)))).map((r) => r.length);
    return { first, notes, requestId, pick, left, shown: await seenNow(requestId) };
  }

  it('erases nothing once a colleague changed a choice, though the counts are as they were', async () => {
    const q = await asked();
    await q.pick(0, 'erase');
    expect(await reasonOf(eraseSeen(q.requestId, q.shown))).toBe('privacy_erasure_changed');
    // One kept and one erased again, as the question said, and not the ones it meant.
    await q.pick(1, 'keep');
    expect(await reasonOf(eraseSeen(q.requestId, q.shown))).toBe('privacy_erasure_changed');
    expect(await q.left()).toEqual([1, 1]);
    expect(await rowsOf('contacts', 'id', q.first.person)).toMatchObject([
      { row: { name: q.first.personName } },
    ]);
    // Asked again, it goes by what is said now.
    await eraseNow(q.requestId);
    expect(await q.left()).toEqual([0, 1]);
  });

  it('erases nothing when a record of theirs came that it did not count', async () => {
    const q = await asked();
    const later = await note(q.first.account, 'Asked for a loan', q.first.lead);
    expect(await reasonOf(eraseSeen(q.requestId, q.shown))).toBe('privacy_erasure_changed');
    expect(await rowsOf('activities', 'id', later)).toHaveLength(1);
    // One more to choose about is asked for by its own sentence.
    const free = await note(q.first.account, 'Wants a visit');
    expect(await reasonOf(eraseSeen(q.requestId, q.shown))).toBe('privacy_erasure_choices_missing');
    expect(await rowsOf('activities', 'id', free)).toHaveLength(1);
  });

  it('is needed on a customer of their own too', async () => {
    const own = await customer();
    const requestId = await inHand('erasure', contact(own.person));
    const page = await pageOf(requestId);
    expect(page).toMatchObject({ items: [], people: 1, others: [], orders: [] });
    expect(page.own.map((o) => `${o.kind}:${o.count}`).sort()).toEqual([
      'customer:1',
      'lead:1',
      'site:1',
    ]);
    expect(await reasonOf(eraseSeen(requestId, null))).toBe('privacy_erasure_changed');
    expect(await accounts(own.account)).toMatchObject([{ name: own.name }]);
    await eraseSeen(requestId, seenOf(page));
    expect(await placesOf(valuesOf(own))).toEqual([]);
  });
});

describe('an erasure asked for by lead', () => {
  const lead1 = (id: string) => ({ kind: 'lead', id });

  it('is refused on a customer with several people, when it is logged and when it is run', async () => {
    const first = await customer();
    // Logged while the customer had one person; another was added since.
    const requestId = await inHand('erasure', lead1(first.lead));
    expect((await caseOf(requestId)).leadOfSeveral).toBe(false);
    const added = await addPerson(first.account);
    const before = [
      await rowsOf('accounts', 'id', first.account),
      await rowsOf('contacts', 'id', first.person),
      await rowsOf('contacts', 'id', added.person),
      await rowsOf('opportunities', 'id', first.lead),
    ];
    expect((await caseOf(requestId)).leadOfSeveral).toBe(true);
    expect(await reasonOf(eraseNow(requestId))).toBe('privacy_lead_several_people');
    expect(await reasonOf(inHand('erasure', lead1(first.lead)))).toBe(
      'privacy_lead_several_people',
    );
    expect([
      await rowsOf('accounts', 'id', first.account),
      await rowsOf('contacts', 'id', first.person),
      await rowsOf('contacts', 'id', added.person),
      await rowsOf('opportunities', 'id', first.lead),
    ]).toEqual(before);
    // A correction or a grievance may still be about the lead.
    expect(await inHand('correction', lead1(first.lead))).toBeDefined();
  });

  it('is no more a copy: that would hand one of them the other’s', async () => {
    const first = await customer();
    const requestId = await inHand('access', lead1(first.lead));
    const added = await addPerson(first.account);
    const several = 'privacy_lead_several_people';
    expect(await reasonOf(run(exec, exportPrivacyRequest, { entityId: 1, requestId }))).toBe(
      several,
    );
    expect(await reasonOf(inHand('access', lead1(first.lead)))).toBe(several);
    expect(await inHand('access', contact(added.person))).toBeDefined();
  });

  it('is refused on a customer whose other person came by a join', async () => {
    const [top, joined] = [await customer(), await customer()];
    await join(top.account, joined.account);
    for (const c of [top, joined]) {
      expect(await reasonOf(inHand('erasure', lead1(c.lead)))).toBe('privacy_lead_several_people');
    }
  });

  it('is done for one person typed in twice, and for the one left when the other is erased', async () => {
    const twice = await customer();
    await addPerson(twice.account, { name: twice.personName.toUpperCase(), phone: twice.phone });
    await erase(lead1(twice.lead));
    expect(await placesOf(valuesOf(twice))).toEqual([]);

    const first = await customer();
    const other = await addPerson(first.account);
    await erase(contact(other.person), 'keep');
    await erase(lead1(first.lead));
    expect(await placesOf([...valuesOf(first), ...theirValues(other)])).toEqual([]);
  });

  it('is told to no one who may not erase, nor about a lead of another company', async () => {
    const first = await customer();
    await addPerson(first.account);
    const several = (who: Principal, entityId = 1) =>
      asPrincipal(who, (ctx) => leadHasSeveralPeople(ctx.tx, entityId, first.lead));
    expect(await several(exec)).toBe(true);
    expect(await several(exec, 2)).toBe(false);
    for (const who of [
      await createTestPrincipal('general_manager', [1]),
      { ...exec, entityIds: [2] },
    ]) {
      await expect(several(who)).rejects.toMatchObject({ cause: { code: '42501' } });
    }
  });
});

describe('a family on one phone', () => {
  // WhatsApp's webhook puts every chat on the customer's newest lead, whoever wrote it: the lead
  // proves nothing of a number two of them have (review 2, H1).
  it.each([
    ['with no lead', false],
    ['on the lead made with the asker', true],
  ])('is asked about a chat and a call %s, and what is kept is the other’s', async (_, onLead) => {
    const first = await customer({ gstin: false });
    const asks = await someone(first);
    const stays = await addPerson(first.account, { phone: asks.phone });
    const shared = await chat(
      first.account,
      asks,
      'Please send the price',
      onLead ? first.lead : null,
    );
    const rang = await call(first.lead, asks.phoneId, 'He wants the bill for the shop');
    const answer = await erase(contact(asks.person), 'keep');
    expect(lines(answer.asked)).toEqual([`call:${rang.id}`, `chat:${shared.id}`]);
    expect(answer.asked.find((i) => i.kind === 'chat')?.text).toBe('Please send the price');
    for (const record of ['chats', 'calls'] as const)
      expect(answer.kept).toContainEqual({ record, count: 1, reason: 'may_be_others' });
    expect(await gone([rang.file])).toEqual([]);
    expect(await rowsOf('copilot_notes', 'provider_call_id', rang.id)).toHaveLength(1);
    // With somebody else on the customer still, theirs is the chat, and the call is asked about.
    const third = await addPerson(first.account);
    expect(lines(await itemsOf(await inHand('erasure', contact(stays.person))))).toEqual([
      `call:${rang.id}`,
    ]);
    await erase(contact(third.person), 'keep');
    expect(await rowsOf('whatsapp_threads', 'id', shared.id)).toMatchObject([
      { row: { wa_id: asks.phone.slice(1), contact_phone_id: stays.phoneId } },
    ]);
    expect(await gone([shared.file])).toEqual([]);
    // Alone on the customer now, the one who stayed takes it with them.
    await erase(contact(stays.person));
    expect(await placesOf([...theirValues(asks), ...theirValues(stays)])).toEqual([]);
    expect(await gone([shared.file])).toEqual([shared.file]);
  });

  it('keeps a chat and a call on a number the asker has too, on a customer that is not theirs', async () => {
    const [mine, hers] = [await customer(), await customer()];
    const asks = await someone(mine);
    const other = await addPerson(hers.account, { phone: asks.phone });
    const [chatted, rang] = [
      await chat(hers.account, asks, 'The well is dry'),
      await call(hers.lead, asks.phoneId, 'She asked for a visit'),
    ];
    // On a customer nobody of the number is a person of, a number of theirs alone is proof enough.
    const alone = await customer();
    const reached = await chat(hers.account, await someone(alone), 'From his own phone');
    const answer = await erase(contact(asks.person));
    expect(await gone([chatted.file, rang.file])).toEqual([]);
    for (const record of ['chats', 'calls'] as const)
      expect(answer.kept).toContainEqual({ record, count: 1, reason: 'may_be_others' });
    expect(await rowsOf('whatsapp_threads', 'id', chatted.id)).toMatchObject([
      { row: { wa_id: asks.phone.slice(1), contact_phone_id: other.phoneId } },
    ]);
    await erase(contact(alone.person));
    expect(await gone([reached.file])).toEqual([reached.file]);
  });

  it('loses the chat when it is chosen to be erased', async () => {
    const first = await customer();
    const asks = await someone(first);
    const stays = await addPerson(first.account, { phone: asks.phone });
    const shared = await chat(first.account, asks, 'Please send the price', first.lead);
    await erase(contact(asks.person), 'erase');
    expect(await gone([shared.file])).toEqual([shared.file]);
    expect(await rowsOf('contact_phones', 'contact_id', stays.person)).toHaveLength(1);
  });
});

describe('customers joined, one through another', () => {
  it('takes with the asker what came from the customer that was theirs, and nothing else', async () => {
    const [top, middle, own] = [await customer(), await customer(), await customer()];
    const mark = testTag(10);
    const mine = {
      note: await note(own.account, `Came by train ${mark}`),
      task: await task(own.account, `Visit ${mark}`, own.lead),
      paper: await paper(own.account, `${mark}.pdf`, '8765'),
      upload: await file('customer_document', `${mark} scan.pdf`, own.account),
    };
    const hers = {
      note: await note(middle.account, 'Has two fields'),
      paper: await paper(middle.account, 'land.pdf', '1111'),
    };
    await join(middle.account, own.account);
    await join(top.account, middle.account);
    // Made after the joins, with three people on the customer: no longer shown to be anyone's.
    const after = await note(top.account, 'Wants a visit on Monday');
    const theirs = async () => [
      await rowsOf('activities', 'id', hers.note),
      await rowsOf('documents', 'id', hers.paper.id),
      await rowsOf('files', 'id', hers.paper.file),
      ...(await Promise.all(
        [top, middle].flatMap((c) => [
          rowsOf('contacts', 'id', c.person),
          rowsOf('contact_phones', 'contact_id', c.person),
          rowsOf('opportunities', 'id', c.lead),
          rowsOf('customer_sites', 'id', c.site),
        ]),
      )),
    ];
    const before = await theirs();
    const answer = await erase(contact(own.person), 'keep');
    expect(lines(answer.asked)).toEqual([`note:${after}`]);
    expect(await placesOf([...valuesOf(own), mark])).toEqual([]);
    expect((await gone([mine.paper.file, mine.upload])).length).toBe(2);
    expect(answer.erased).toMatchObject({
      customers: 1,
      leads: 1,
      sites: 1,
      notes: 1,
      documents: 1,
    });
    expect(await theirs()).toEqual(before);
  });

  it('names a customer an earlier request blanked nowhere among those that stay', async () => {
    const [stays, one, two] = [await customer(), await customer(), await customer()];
    await join(stays.account, one.account);
    await join(stays.account, two.account);
    await erase(contact(one.person));
    const answer = await erase(contact(two.person));
    expect(answer.kept).toContainEqual({
      record: 'shared_customer',
      count: 1,
      reason: 'other_people',
    });
  });
});

describe('an order under way', () => {
  it('keeps what it stands on until it is cancelled, and the request in hand', async () => {
    const own = await customer();
    const filed = await paper(own.account, 'bill.pdf', '2468');
    const so = await order(own.account, own.lead, own.site);
    const answer = await erase(contact(own.person));
    expect(answer.waiting).toEqual([
      { record: 'customer', count: 1, orderId: so.id, orderNo: so.no },
      { record: 'documents', count: 1, orderId: so.id, orderNo: so.no },
      { record: 'quotes', count: 1, orderId: so.id, orderNo: so.no },
      { record: 'sites', count: 1, orderId: so.id, orderNo: so.no },
    ]);
    // The person is gone; the order can go on with the name, the place and the papers.
    expect(answer.erased).toMatchObject({
      people: 1,
      phones: 1,
      customers: 0,
      sites: 0,
      documents: 0,
    });
    expect(answer.kept.map((k) => k.record)).toEqual(['audit_trail']);
    expect(await accounts(own.account)).toMatchObject([
      { name: own.name, gstin: own.gstin, archived: false, anonymised: false },
    ]);
    expect(await gone([...so.files, filed.file])).toEqual([]);
    const told = { entityId: ENTITY, requestId: answer.id };
    expect(
      await reasonOf(run(exec, answerPrivacyRequest, { ...told, answer: 'All erased.' })),
    ).toBe('privacy_erasure_waiting');
    expect(
      await reasonOf(run(exec, refusePrivacyRequest, { ...told, refusedReason: 'Not ours.' })),
    ).toBe('privacy_erasure_waiting');
    expect(await reasonOf(eraseNow(answer.id))).toBe('privacy_orders_under_way');

    await setOrder(so.id, 'cancelled');
    const { erasure } = await eraseNow(answer.id);
    expect(erasure.waiting).toEqual([]);
    expect(erasure.erased).toMatchObject({
      people: 1,
      customers: 1,
      sites: 1,
      documents: 1,
      files: 3,
    });
    expect(await placesOf(valuesOf(own))).toEqual([]);
    expect((await gone([...so.files, filed.file])).length).toBe(3);
    expect(await reasonOf(eraseNow(answer.id))).toBe('privacy_already_erased');
    // Their records are gone, so the person is told that, not that they were refused.
    expect(
      await reasonOf(run(exec, refusePrivacyRequest, { ...told, refusedReason: 'Not ours.' })),
    ).toBe('privacy_erased_not_refused');
    await run(exec, answerPrivacyRequest, { ...told, answer: 'All erased.' });
  });

  it('that the law comes to keep is told as kept, with its reason', async () => {
    const own = await customer();
    const so = await order(own.account, own.lead, own.site, 'draft');
    const answer = await erase(contact(own.person));
    expect(answer.waiting.map((w) => w.record)).toEqual(['customer', 'quotes', 'sites']);
    await asMigrator(
      (
        m,
      ) => m`update sales_orders set state = 'confirmed', confirmed_at = now(), confirmed_by = ${exec.id}
                where id = ${so.id}`,
    );
    await setOrder(so.id, 'dispatched');
    const { erasure } = await eraseNow(answer.id);
    expect(erasure.waiting).toEqual([]);
    expect(erasure.erased).toMatchObject({ customers: 0, sites: 0 });
    for (const record of ['customer', 'sites', 'quotes', 'orders'] as const) {
      expect(erasure.kept).toContainEqual({ record, count: 1, reason: 'tax_records' });
    }
    expect(await accounts(own.account)).toMatchObject([{ name: own.name, gstin: own.gstin }]);
    expect(await gone(so.files)).toEqual([]);
  });

  it('of the asker on a customer others share waits the same, and the other’s order never does', async () => {
    const [stays, own] = [await customer(), await customer()];
    const mine = await order(own.account, own.lead, own.site);
    const hers = await order(stays.account, stays.lead, stays.site);
    await join(stays.account, own.account);
    const answer = await erase(contact(own.person));
    expect(answer.waiting).toEqual(
      ['customer', 'quotes', 'sites'].map((record) => ({
        record,
        count: 1,
        orderId: mine.id,
        orderNo: mine.no,
      })),
    );
    await setOrder(mine.id, 'cancelled');
    await eraseNow(answer.id);
    expect(await placesOf(valuesOf(own))).toEqual([]);
    expect((await gone([...mine.files, ...hers.files])).sort()).toEqual([...mine.files].sort());
    expect(await accounts(stays.account)).toMatchObject([{ name: stays.name, gstin: stays.gstin }]);
    expect(await rowsOf('customer_sites', 'id', stays.site)).toMatchObject([
      { row: { address: `${stays.name} road` } },
    ]);
  });

  it('waits for the next order that stands on the same records', async () => {
    const own = await customer();
    const first = await order(own.account, own.lead, own.site);
    const second = await order(own.account, await lead(own.account, own.site), own.site);
    const answer = await erase(contact(own.person));
    await setOrder(first.id, 'cancelled');
    const { erasure } = await eraseNow(answer.id);
    expect(erasure.waiting.every((w) => w.orderId === second.id)).toBe(true);
    expect((await gone([...first.files, ...second.files])).sort()).toEqual([...first.files].sort());
    await setOrder(second.id, 'cancelled');
    await eraseNow(answer.id);
    expect(await placesOf(valuesOf(own))).toEqual([]);
  });
});

describe('a customer called by the asker’s name, with an open order', () => {
  /** Two people on a customer that bears the first one's name, and a paper filed for it. */
  async function named() {
    const mark = testTag(10);
    const first = await customer({ personName: `Prabhu ${mark}` });
    await asMigrator(
      (m) =>
        m`update accounts set name = ${`Prabhu ${mark} and family`} where id = ${first.account}`,
    );
    const stays = await addPerson(first.account);
    return {
      first: { ...first, name: `Prabhu ${mark} and family` },
      stays,
      filed: await paper(first.account, 'card.pdf', '9753'),
      theirLead: await lead(first.account),
    };
  }

  it.each([
    ['their own', true],
    ['the other person’s', false],
  ])('keeps the name, the GSTIN and the papers until %s is closed', async (_, own) => {
    const f = await named();
    const so = await order(
      f.first.account,
      own ? f.first.lead : f.theirLead,
      own ? f.first.site : null,
    );
    const before = await rowsOf('accounts', 'id', f.first.account);
    const requestId = await inHand('erasure', contact(f.first.person));
    // The case says so before anything is erased.
    const shown = await pageOf(requestId);
    expect(shown.items.find((i) => i.kind === 'customer')?.order).toEqual({
      id: so.id,
      no: so.no,
      entityId: 1,
    });
    expect(shown.orders).toEqual(own ? [{ id: so.id, no: so.no, entityId: 1 }] : []);

    // The other person's enquiry stays, and their order with it.
    const answer = await erase(contact(f.first.person), (i) =>
      i.kind === 'lead' ? 'keep' : 'erase',
    );
    expect(answer.waiting.map((w) => [w.record, w.orderId])).toEqual(
      (own ? ['customer', 'documents', 'quotes', 'sites'] : ['customer', 'documents']).map(
        (record) => [record, so.id],
      ),
    );
    const [was] = before as { row: { name: string; gstin: string } }[];
    expect(await accounts(f.first.account)).toMatchObject([
      { name: was?.row.name, gstin: f.first.gstin, archived: false },
    ]);
    expect(await gone([f.filed.file])).toEqual([]);

    // A row written meanwhile holds the name; one that does not, of the customer that stays, stays.
    const [holds, plain] = [newId(), newId()];
    await asMigrator(async (m) => {
      for (const [id, name] of [
        [holds, was?.row.name ?? ''],
        [plain, 'Somebody'],
      ] as const)
        await m`insert into audit_logs (id, entity_id, actor_principal_id, actor_kind, command,
                                        aggregate_type, aggregate_id, outcome, input_json)
          values (${id}, 1, ${exec.id}, 'user', 'test.order', 'customer', ${f.first.account}, 'ok',
                  ${m.json({ accountId: f.first.account, name })})`;
    });
    const kept = await rowsOf('audit_logs', 'id', plain);
    await setOrder(so.id, 'cancelled');
    const { erasure } = await eraseNow(answer.id);
    expect(erasure.waiting).toEqual([]);
    expect(erasure.erased).toMatchObject({ customers: 0, customer_names: 1, documents: 1 });
    expect(await accounts(f.first.account)).toMatchObject([
      { name: f.stays.name, gstin: null, archived: false, anonymised: false },
    ]);
    expect(await gone([f.filed.file])).toEqual([f.filed.file]);
    expect(await placesOf([was?.row.name ?? '', ...valuesOf(f.first)])).toEqual([]);
    expect(await rowsOf('audit_logs', 'id', plain)).toEqual(kept);
  });

  it('keeps the name for good when the law comes to keep the order', async () => {
    const f = await named();
    const so = await order(f.first.account, f.theirLead, null);
    const answer = await erase(contact(f.first.person), 'erase');
    await setOrder(so.id, 'dispatched');
    const { erasure } = await eraseNow(answer.id);
    expect(await accounts(f.first.account)).toMatchObject([
      { name: f.first.name, gstin: f.first.gstin },
    ]);
    expect(erasure.erased.customer_names).toBe(0);
    for (const record of ['customer', 'documents'] as const)
      expect(erasure.kept).toContainEqual({ record, count: 1, reason: 'tax_records' });
    expect(await gone([f.filed.file])).toEqual([]);
  });

  it('takes the name at once with no open order, and says that the customer stays', async () => {
    const f = await named();
    const answer = await erase(contact(f.first.person), 'erase');
    expect(answer.erased).toMatchObject({ customers: 0, customer_names: 1 });
    expect(await accounts(f.first.account)).toMatchObject([{ name: f.stays.name, gstin: null }]);
  });
});

describe('a paper of the asker’s on a customer that keeps its name', () => {
  it('waits for their own open order and for no one else’s', async () => {
    const [stays, own] = [await customer(), await customer()];
    await join(stays.account, own.account);
    const filed = await paper(stays.account, 'card.pdf', '8642');
    // Made after the join, on the enquiry that is theirs.
    const mine = await order(stays.account, own.lead, null);
    const hers = await order(stays.account, stays.lead, stays.site);
    const answer = await erase(contact(own.person), 'erase');
    expect(answer.asked.map((i) => i.recordId)).toEqual([filed.id]);
    expect(answer.waiting).toContainEqual({
      record: 'documents',
      count: 1,
      orderId: mine.id,
      orderNo: mine.no,
    });
    expect(await gone([filed.file])).toEqual([]);
    await setOrder(mine.id, 'cancelled');
    const { erasure } = await eraseNow(answer.id);
    expect(erasure.waiting).toEqual([]);
    expect(await gone([filed.file])).toEqual([filed.file]);
    expect(await gone(hers.files)).toEqual([]);
  });
});

describe('a tax record', () => {
  it('of the asker’s keeps what the law asks, on a customer others share as on one of their own', async () => {
    const [stays, own] = [await customer(), await customer()];
    const so = await order(own.account, own.lead, own.site);
    await setOrder(so.id, 'dispatched');
    const filed = await paper(own.account, 'bill.pdf', '1357');
    await join(stays.account, own.account);
    const answer = await erase(contact(own.person));
    for (const record of ['customer', 'orders', 'quotes', 'sites'] as const) {
      expect(answer.kept).toContainEqual({ record, count: 1, reason: 'tax_records' });
    }
    expect(answer.waiting).toEqual([]);
    expect(await accounts(own.account)).toMatchObject([{ name: own.name, gstin: own.gstin }]);
    expect(await gone([...so.files, filed.file])).toEqual([]);
    expect(await placesOf([own.personName, own.phone.slice(-10)])).toEqual([]);
  });
});

describe('what the case tells before the erasure', () => {
  it('what goes unasked by kind, each such record when it is asked for, who works an enquiry, and who else is on the customer', async () => {
    const f = await family();
    await asMigrator(
      (m) => m`update opportunities set owner_id = ${exec.id} where id = ${f.theirLead}`,
    );
    const requestId = await inHand('erasure', contact(f.asks.person));
    const page = await pageOf(requestId);
    expect(page.theirs).toBeNull();
    const full = await asPrincipal(exec, (ctx) =>
      listPrivacyItems(ctx, { entityId: ENTITY, requestId, theirs: true }),
    );
    // Asked for or not, the last question sends the same.
    expect(full.version).toBe(page.version);
    const theirs = (full.theirs ?? []).map((i) => i.recordId);
    expect(theirs).toEqual(
      expect.arrayContaining([f.first.lead, f.own.chat.id, f.own.call.id, f.own.note, f.own.task]),
    );
    expect(theirs).not.toContain(f.other.chat.id);
    expect(theirs).toHaveLength(page.own.reduce((n, o) => n + o.count, 0));
    for (const { kind, count } of page.own)
      expect((full.theirs ?? []).filter((i) => i.kind === kind)).toHaveLength(count);
    expect(full.theirs?.find((i) => i.recordId === f.own.note)?.text).toContain(f.mark);
    expect(page.others).toEqual([f.stays.name]);
    const [name] = await asMigrator(
      (m) => m<{ name: string }[]>`
        select display_name as name from principals where id = ${exec.id}`,
    );
    expect(page.items.find((i) => i.recordId === f.theirLead)?.owner).toBe(name?.name);
  });

  it('which of two people of one name it is about', async () => {
    const mark = `Suresh ${testTag(8)}`;
    const both = [await customer({ personName: mark }), await customer({ personName: mark })];
    for (const c of both) {
      const requestId = await inHand('erasure', contact(c.person));
      const about = () =>
        asPrincipal(exec, (ctx) => getPrivacyRequest(ctx, { entityId: ENTITY, requestId }));
      expect(await about()).toMatchObject({
        subject: { name: mark },
        subjectCustomer: c.name,
        subjectPhoneLast4: c.phone.slice(-4),
      });
      await eraseNow(requestId);
      expect(await about()).toMatchObject({ subjectCustomer: null, subjectPhoneLast4: null });
    }
  });

  it('that a person was typed in again', async () => {
    const [first, again] = [await customer(), await customer()];
    await onePerson(first.person, again.person);
    expect((await pageOf(await inHand('erasure', contact(first.person)))).people).toBe(1);
    await join(first.account, again.account);
    expect((await pageOf(await inHand('erasure', contact(first.person)))).people).toBe(2);
  });
});

/** What is there still of a site's own words. */
const addressOf = async (site: string) =>
  (await rowsOf('customer_sites', 'id', site)).map(
    (r) => (r as { row: { address: string | null } }).row.address,
  );

/** A row of the audit trail about a customer. */
async function trail(account: string, input: Record<string, unknown>): Promise<string> {
  const id = newId();
  await asMigrator(
    (m) => m`insert into audit_logs (id, entity_id, actor_principal_id, actor_kind, command,
                                     aggregate_type, aggregate_id, outcome, input_json)
      values (${id}, 1, ${exec.id}, 'user', 'test.trail', 'account', ${account}, 'ok',
              ${m.json({ accountId: account, ...input })})`,
  );
  return id;
}

/** A project at a site, of an order that is over, or none. */
async function projectAt(account: string, orderId: string, site: string): Promise<string> {
  const id = await signedProject(account, orderId, 'Site engineer');
  await asMigrator((m) => m`update projects set site_id = ${site} where id = ${id}`);
  return id;
}

async function claimAt(account: string, site: string): Promise<string> {
  const id = await claimOf(account);
  // Written past the guard of a claim's steps, which no screen lets move its place alone.
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update warranty_claims set site_id = ${site} where id = ${id}`;
    }),
  );
  return id;
}

// Each case here holds one rule that keeps what is another person's, or what a law or an order
// needs (review 2, M8).
describe('what the other person or the law needs is left', () => {
  it.each(['order', 'project', 'claim'] as const)(
    'the place of the asker’s, when an %s of somebody else’s stands at it',
    async (work) => {
      const [stays, own] = [await customer(), await customer()];
      await join(stays.account, own.account);
      if (work === 'order') await order(stays.account, stays.lead, own.site);
      else if (work === 'claim') await claimAt(stays.account, own.site);
      else {
        const so = await order(stays.account, stays.lead, null);
        await projectAt(stays.account, so.id, own.site);
      }
      const requestId = await inHand('erasure', contact(own.person));
      expect((await itemsOf(requestId)).map((i) => i.recordId)).not.toContain(own.site);
      for (const item of await itemsOf(requestId)) await choose(requestId, item, 'erase');
      await eraseNow(requestId);
      expect(await addressOf(own.site)).toEqual([`${own.name} road`]);
    },
  );

  it('the place of the asker’s on an enquiry of somebody else’s, which is asked about', async () => {
    const [stays, own] = [await customer(), await customer()];
    await join(stays.account, own.account);
    await asMigrator(
      (m) => m`update opportunities set site_id = ${own.site} where id = ${stays.lead}`,
    );
    const answer = await erase(contact(own.person), 'keep');
    expect(lines(answer.asked)).toEqual([`site:${own.site}`]);
    expect(await addressOf(own.site)).toEqual([`${own.name} road`]);
  });

  it.each(['chat', 'call'] as const)(
    'an enquiry made with the asker that somebody else’s %s is on, which is asked about',
    async (kind) => {
      const first = await customer({ gstin: false });
      const stays = await addPerson(first.account);
      if (kind === 'chat') await chat(first.account, stays, 'Her message', first.lead);
      else await call(first.lead, stays.phoneId, 'Her call');
      const answer = await erase(contact(first.person), 'keep');
      expect(lines(answer.asked)).toEqual([`lead:${first.lead}`]);
      expect(await rowsOf('opportunities', 'id', first.lead)).toMatchObject([
        { row: { anonymised_at: null } },
      ]);
    },
  );

  it('the rows that name somebody whose longer name holds the asker’s', async () => {
    const mark = testTag(10);
    const first = await customer({ personName: `Ram ${mark}`, gstin: false });
    const stays = await addPerson(first.account, { name: `Ram ${mark} Kumar` });
    const theirs = await trail(first.account, { name: stays.name });
    const free = await note(first.account, `${stays.name} pays for this`);
    const before = await rowsOf('audit_logs', 'id', theirs);
    const answer = await erase(contact(first.person), 'keep');
    expect(answer.asked).toMatchObject([{ recordId: free, namesAsker: false }]);
    expect(await rowsOf('audit_logs', 'id', theirs)).toEqual(before);
    expect(await rowsOf('activities', 'id', free)).toHaveLength(1);
  });

  it('the rows that hold a number somebody of another customer has too', async () => {
    const [first, elsewhere] = [await customer(), await customer()];
    await addPerson(first.account);
    await addPerson(elsewhere.account, { phone: first.phone });
    const [shared, own] = [
      await trail(first.account, { phone: first.phone }),
      await trail(first.account, { name: first.personName }),
    ];
    const before = await rowsOf('audit_logs', 'id', shared);
    await erase(contact(first.person), 'keep');
    expect(await rowsOf('audit_logs', 'id', shared)).toEqual(before);
    expect(JSON.stringify(await rowsOf('audit_logs', 'id', own))).not.toContain(first.personName);
  });

  it.each(['project', 'claim'] as const)(
    'the place a %s came to stand at while the order was open',
    async (work) => {
      const own = await customer();
      const so = await order(own.account, own.lead, own.site);
      const other = await order(own.account, await lead(own.account), null);
      const answer = await erase(contact(own.person));
      if (work === 'claim') await claimAt(own.account, own.site);
      else await projectAt(own.account, other.id, own.site);
      await setOrder(so.id, 'cancelled');
      const { erasure } = await eraseNow(answer.id);
      expect(await addressOf(own.site)).toEqual([`${own.name} road`]);
      expect(erasure.kept).toContainEqual({ record: 'sites', count: 1, reason: 'tax_records' });
    },
  );

  it('the place the next open order stands at', async () => {
    const own = await customer();
    const first = await order(own.account, own.lead, own.site);
    const second = await order(own.account, await lead(own.account, own.site), own.site);
    const answer = await erase(contact(own.person));
    await setOrder(first.id, 'cancelled');
    const { erasure } = await eraseNow(answer.id);
    expect(await addressOf(own.site)).toEqual([`${own.name} road`]);
    expect(erasure.waiting).toContainEqual({
      record: 'sites',
      count: 1,
      orderId: second.id,
      orderNo: second.no,
    });
  });

  it('the rows of a file that brought the customer’s other people', async () => {
    const first = await customer();
    const stays = await addPerson(first.account);
    const job = newId();
    const sheet = await file('import', 'leads.csv');
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into import_jobs (id, entity_id, kind, file_id, format, columns_json, created_by)
          values (${job}, 1, 'accounts', ${sheet}, 'csv', '[]'::jsonb, ${exec.id})`;
        for (const [n, phone] of [first.phone, stays.phone].entries())
          await tx`insert into import_rows (job_id, entity_id, row_no, raw_json, state, created_type, created_id, created_by)
            values (${job}, 1, ${n + 1}, ${tx.json({ phone })}, 'committed', 'account_link', ${first.account}, ${exec.id})`;
      }),
    );
    await erase(contact(first.person), 'keep');
    const rows = await asMigrator(
      (m) => m<{ raw: unknown }[]>`
        select raw_json as raw from import_rows where job_id = ${job} order by row_no`,
    );
    expect(rows.map((x) => x.raw)).toEqual([{}, { phone: stays.phone }]);
  });
});

// And each of these one that takes, or tells, what is the asker's.
describe('what is the asker’s goes, or is told', () => {
  it('the rows written about what waited, when it goes', async () => {
    const own = await customer();
    const filed = await paper(own.account, 'bill.pdf', '2468');
    const so = await order(own.account, own.lead, own.site);
    const answer = await erase(contact(own.person));
    const rows = [
      await trail(own.account, { village: 'Kotputli' }),
      ...(await Promise.all(
        [
          ['site', own.site],
          ['document', filed.id],
        ].map(async ([type, id]) => {
          const row = newId();
          await asMigrator(
            (m) => m`insert into audit_logs (id, entity_id, actor_principal_id, actor_kind, command,
                                             aggregate_type, aggregate_id, outcome, input_json)
              values (${row}, 1, ${exec.id}, 'user', 'test.trail', ${type ?? ''}, ${id ?? ''}, 'ok',
                      ${m.json({ village: 'Kotputli' })})`,
          );
          return row;
        }),
      )),
    ];
    await setOrder(so.id, 'cancelled');
    await eraseNow(answer.id);
    for (const row of rows)
      expect(JSON.stringify(await rowsOf('audit_logs', 'id', row))).not.toContain('Kotputli');
  });

  it('a row that holds the GSTIN of the customer whose name goes', async () => {
    const mark = testTag(10);
    const first = await customer({ personName: `Ramesh ${mark}` });
    await asMigrator(
      (m) => m`update accounts set name = ${`Ramesh ${mark}`} where id = ${first.account}`,
    );
    await addPerson(first.account);
    const [holds, plain] = [
      await trail(first.account, { gstin: first.gstin }),
      await trail(first.account, { village: 'Kotputli' }),
    ];
    const before = await rowsOf('audit_logs', 'id', plain);
    await erase(contact(first.person), 'erase');
    expect(JSON.stringify(await rowsOf('audit_logs', 'id', holds))).not.toContain(first.gstin);
    expect(await rowsOf('audit_logs', 'id', plain)).toEqual(before);
  });

  it('the notices about their tasks, what the Co-pilot wrote with no call, and no one else’s', async () => {
    const f = await family();
    const theirTask = await task(f.first.account, `${f.stays.name} wants a visit`, f.theirLead);
    const [mine, hers] = [newId(), newId()];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        for (const [id, about] of [
          [mine, f.own.task],
          [hers, theirTask],
        ] as const)
          await tx`insert into notifications (id, user_id, entity_id, type, subject_type, subject_id, dedupe_key)
            values (${id}, ${exec.id}, 1, 'call_due', 'task', ${about}, ${`test:${id}`})`;
        for (const about of [f.first.lead, f.theirLead])
          await tx`insert into copilot_notes (id, entity_id, opportunity_id, kind, body, created_by)
            values (${newId()}, 1, ${about}, 'brief', ${`Brief on ${about}`}, ${exec.id})`;
      }),
    );
    await erase(contact(f.asks.person), 'keep');
    expect(await rowsOf('notifications', 'id', mine)).toEqual([]);
    expect(await rowsOf('notifications', 'id', hers)).toHaveLength(1);
    expect(await placesOf([`Brief on ${f.first.lead}`])).toEqual([]);
    expect(await placesOf([`Brief on ${f.theirLead}`])).toEqual(['copilot_notes.body']);
  });

  it('an order known only by its enquiry, which was chosen to go', async () => {
    const f = await family();
    const so = await order(f.first.account, f.theirLead, null);
    const requestId = await inHand('erasure', contact(f.asks.person));
    const items = await itemsOf(requestId);
    // The enquiry says that an order is open on it.
    expect(items.find((i) => i.recordId === f.theirLead)?.order?.id).toBe(so.id);
    for (const item of items) await choose(requestId, item, 'erase');
    const { erasure } = await eraseNow(requestId);
    expect(erasure.waiting).toContainEqual({
      record: 'quotes',
      count: 1,
      orderId: so.id,
      orderNo: so.no,
    });
    await setOrder(so.id, 'cancelled');
    await eraseNow(requestId);
    expect((await gone(so.files)).length).toBe(2);
  });

  it('a file sent on WhatsApp, asked about once, with its chat', async () => {
    const first = await customer();
    await addPerson(first.account);
    const stays = await addPerson(first.account, { phone: first.phone });
    const shared = await chat(first.account, stays, 'Here is the card', first.lead);
    const so = await order(first.account, first.lead, null);
    const project = await signedProject(first.account, so.id, first.personName);
    // Taken in and masked, and filed by nobody yet.
    const masked = await file('customer_document', 'card.jpg', first.account);
    const [request, source] = [newId(), await file('whatsapp_media', 'card.jpg')];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into document_requests (id, entity_id, project_id, account_id, step_key,
                                                requirement_keys, requested_on, requested_by)
          values (${request}, 1, ${project}, ${first.account}, 'survey', array['identity_proof'], current_date, ${exec.id})`;
        await tx`insert into document_intakes (id, entity_id, request_id, project_id, account_id, thread_id,
                                               message_id, source_file_id, state, sender_is_customer, scan_clean,
                                               masked_file_id, sensitive, classified_at, review_reason, created_by)
          values (${newId()}, 1, ${request}, ${project}, ${first.account}, ${shared.id}, ${newId()}, ${source},
                  'masked', true, true, ${masked}, true, now(), 'identity_paper', ${exec.id})`;
      }),
    );
    const answer = await erase(contact(first.person), 'erase');
    expect(lines(answer.asked)).toEqual([`chat:${shared.id}`]);
    expect(await gone([masked, source])).toHaveLength(2);
  });

  it('a claim of theirs, which the law keeps', async () => {
    const [stays, own] = [await customer(), await customer()];
    await claimOf(own.account);
    await claimOf(stays.account);
    await join(stays.account, own.account);
    const answer = await erase(contact(own.person));
    expect(answer.kept).toContainEqual({
      record: 'warranty_claims',
      count: 1,
      reason: 'warranty',
    });
  });

  it('a customer that only holds a product another one had loses its name, and is not marked as one with nothing left', async () => {
    const [own, had, plain] = [await customer(), await customer(), await customer()];
    const pump = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked)
          values (${pump}, ${`SE-${pump}`}, ${`Pump ${pump}`}, 'pump', '8413', 'nos', true)`;
        await tx`insert into serials (id, entity_id, item_id, serial_no, state, account_id, created_by)
          values (${newId()}, 1, ${pump}, ${testTag(10)}, 'with_customer', ${had.account}, ${exec.id})`;
      }),
    );
    await onePerson(own.person, had.person);
    await join(own.account, had.account);
    for (const c of [own, plain]) await erase(contact(c.person));
    expect(await accounts(own.account, had.account, plain.account)).toMatchObject([
      { name: '', anonymised: false },
      { name: had.name },
      { name: '', anonymised: true },
    ]);
  });
});

describe('at the same time', () => {
  it('two people of one customer each ask, and both are erased whole', async () => {
    const [one, two] = [await customer(), await customer()];
    await join(one.account, two.account);
    const requests = [
      await inHand('erasure', contact(one.person)),
      await inHand('erasure', contact(two.person)),
    ];
    // The customer that stays was the first one's alone: its name is asked about.
    for (const id of requests)
      for (const item of await itemsOf(id)) await choose(id, item, 'erase');
    const both = await Promise.allSettled(requests.map((id) => eraseNow(id)));
    // The second was asked while the first person was still there: it is asked again.
    expect(both.some((r) => r.status === 'fulfilled')).toBe(true);
    for (const [i, id] of requests.entries()) {
      const done = both[i];
      if (done?.status !== 'rejected') continue;
      expect(await reasonOf(Promise.reject(done.reason as Error))).toBe('privacy_erasure_changed');
      await eraseNow(id);
    }
    expect(await placesOf([...valuesOf(one), ...valuesOf(two)])).toEqual([]);
  });

  it('a join that commits first is waited for, and what it brought is asked about or erased', async () => {
    const [stays, own] = [await customer(), await customer()];
    const requestId = await inHand('erasure', contact(own.person));
    const [, erased] = await Promise.allSettled([
      join(stays.account, own.account),
      eraseNow(requestId),
    ]);
    if (erased.status === 'rejected') await eraseNow(requestId);
    expect(await placesOf(valuesOf(own))).toEqual([]);
    expect(await rowsOf('contacts', 'id', stays.person)).toMatchObject([
      { row: { name: stays.personName } },
    ]);
    expect(await accounts(stays.account)).toMatchObject([{ name: stays.name, gstin: stays.gstin }]);
  });
});

describe('a join while a request is open', () => {
  it('leaves each choice with its record, and asks about what is new', async () => {
    const [ours, theirs] = [await customer({ gstin: false }), await customer()];
    await addPerson(ours.account);
    const chosen = await note(ours.account, `Gate is on the left ${testTag(10)}`);
    const hers = await note(theirs.account, 'Has two fields');
    const requestId = await inHand('erasure', contact(ours.person));
    const [first] = await itemsOf(requestId);
    if (first === undefined) throw new Error('nothing was asked');
    expect(first.recordId).toBe(chosen);
    await choose(requestId, first, 'erase');

    await join(theirs.account, ours.account);
    // The other customer's own note is its people's, and no choice about ours reaches it.
    expect(await itemsOf(requestId)).toMatchObject([{ recordId: chosen, choice: 'erase' }]);
    const later = await note(theirs.account, 'Wants a visit on Monday');
    expect(await reasonOf(eraseNow(requestId))).toBe('privacy_erasure_choices_missing');
    const [fresh] = (await itemsOf(requestId)).filter((i) => i.choice === null);
    if (fresh === undefined) throw new Error('the new note was not asked about');
    expect(fresh.recordId).toBe(later);
    await choose(requestId, fresh, 'keep');
    await eraseNow(requestId);
    expect(await rowsOf('activities', 'id', chosen)).toEqual([]);
    expect(await rowsOf('activities', 'id', hers)).toHaveLength(1);
    expect(await rowsOf('activities', 'id', later)).toHaveLength(1);
  });

  it('calls a customer that is joined away by its own people, never another customer’s', async () => {
    const mark = testTag(10);
    // The oldest of the asker's customers, with someone who has nothing to do with the other two.
    const elsewhere = await customer({ gstin: false });
    const ours = await customer({ personName: `Ramesh ${mark}` });
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`update accounts set name = ${`Ramesh ${mark} and family`} where id = ${ours.account}`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${elsewhere.account}, ${ours.person}, 'family', ${exec.id})`;
      }),
    );
    const stays = await addPerson(ours.account);
    const into = await customer();
    const requestId = await inHand('erasure', contact(ours.person));
    const named = (items: PrivacyItemDto[]) => items.filter((i) => i.kind === 'customer');
    const [item] = named(await itemsOf(requestId));
    if (item === undefined) throw new Error('the name was not asked about');
    expect(item.recordId).toBe(ours.account);
    await choose(requestId, item, 'erase');

    await join(into.account, ours.account);
    expect(named(await itemsOf(requestId))).toMatchObject([
      { recordId: ours.account, choice: 'erase' },
    ]);
    await eraseNow(requestId);
    expect(
      (await accounts(ours.account, into.account, elsewhere.account)).map((a) => a.name),
    ).toEqual([stays.name, into.name, elsewhere.name]);
    expect(await placesOf([`Ramesh ${mark}`])).toEqual([]);
  });

  it('whose undoing takes a record away leaves the choice about it without effect', async () => {
    const [ours, theirs] = [await customer(), await customer()];
    // Their note, that names the asker: asked about while the two are one customer.
    const hers = await note(theirs.account, `Neighbour of ${ours.personName}`);
    const merge = await join(ours.account, theirs.account);
    const requestId = await inHand('erasure', contact(ours.person));
    const items = await itemsOf(requestId);
    expect(items.map((i) => i.recordId)).toContain(hers);
    for (const item of items) await choose(requestId, item, 'erase');

    await undo(merge.id);
    const before = await Promise.all(
      (['opportunities', 'customer_sites', 'activities'] as const).map((t) =>
        rowsOf(t, 'account_id', theirs.account),
      ),
    );
    // The asker is alone on their customer again: nothing is asked, and theirs is not reached.
    expect(await itemsOf(requestId)).toEqual([]);
    await eraseNow(requestId);
    expect(
      await Promise.all(
        (['opportunities', 'customer_sites', 'activities'] as const).map((t) =>
          rowsOf(t, 'account_id', theirs.account),
        ),
      ),
    ).toEqual(before);
    expect(await accounts(theirs.account)).toMatchObject([
      { name: theirs.name, gstin: theirs.gstin, reached: false },
    ]);
    expect((await accounts(ours.account))[0]).toMatchObject({ name: '', reached: true });
  });
});

describe('the choice', () => {
  const listed = (who: Principal, requestId: string) =>
    asPrincipal(who, (ctx) => listPrivacyItems(ctx, { entityId: 1, requestId }));
  const codeOf = (promise: Promise<unknown>) =>
    promise.then(
      () => 'done',
      (e: unknown) => (e as { code?: string }).code ?? String(e),
    );

  it('is made by who may erase and open the record, about a record the request asks about', async () => {
    const first = await customer({ gstin: false });
    await addPerson(first.account);
    const free = await note(first.account, 'Gate is on the left');
    const requestId = await inHand('erasure', contact(first.person));
    const input = { entityId: 1, requestId, kind: 'note', recordIds: [free], choice: 'erase' };
    for (const role of ['general_manager', 'sales_team_lead', 'system:workers'] as const) {
      const who = await createTestPrincipal(role, [1]);
      expect(await codeOf(run(who, choosePrivacyItem, input)), role).toBe('forbidden');
      expect(await codeOf(listed(who, requestId)), role).toBe('forbidden');
    }
    // Another company's request, or a company outside the caller's.
    expect(await reasonOf(run(exec, choosePrivacyItem, { ...input, entityId: 2 }))).toBe(
      'privacy_request_missing',
    );
    const outside = await createTestPrincipal('executive', [2]);
    expect(await codeOf(run(outside, choosePrivacyItem, input))).toBe('forbidden');
    expect(await codeOf(listed(outside, requestId))).toBe('forbidden');
    // Only what is asked: not a record shown to be someone's, nor one of another kind.
    for (const wrong of [
      { kind: 'lead', recordIds: [first.lead] },
      { kind: 'task', recordIds: [free] },
    ]) {
      expect(await reasonOf(run(exec, choosePrivacyItem, { ...input, ...wrong }))).toBe(
        'privacy_item_missing',
      );
    }
    // The choice changes until the erasure, and is recorded without the record's words.
    const [item] = await itemsOf(requestId);
    if (item === undefined) throw new Error('nothing was asked');
    await choose(requestId, item, 'keep');
    await choose(requestId, item, 'erase');
    expect(await itemsOf(requestId)).toMatchObject([{ choice: 'erase' }]);
    const trail = await asMigrator(
      (m) => m<{ row: string }[]>`
        select to_jsonb(l)::text as row from audit_logs l
         where l.command = 'privacy.request.item.choose' and l.aggregate_id = ${requestId}`,
    );
    expect(trail.filter((t) => t.row.includes('"erase"')).length).toBeGreaterThan(0);
    expect(JSON.stringify(trail)).not.toContain('Gate is on the left');
    await eraseNow(requestId);
    expect(await reasonOf(choose(requestId, item, 'keep'))).toBe('privacy_already_erased');
  });

  it('about a record of a company the caller is not in is told by its kind and day only', async () => {
    const first = await customer({ gstin: false });
    await addPerson(first.account);
    const away = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into account_entities (id, account_id, entity_id, created_by)
          values (${newId()}, ${first.account}, 2, ${exec.id})`;
        await tx`insert into activities (id, entity_id, account_id, type, actor_principal_id, body)
          values (${away}, 2, ${first.account}, 'note', ${exec.id}, 'Said by phone')`;
      }),
    );
    const requestId = await inHand('erasure', contact(first.person));
    const here = await createTestPrincipal('executive', [1]);
    const { items } = await listed(here, requestId);
    expect(items).toMatchObject([
      { kind: 'note', recordId: away, entityId: 2, closed: 'elsewhere', text: null, detail: null },
    ]);
    const input = { entityId: 1, requestId, kind: 'note', recordIds: [away], choice: 'erase' };
    expect(await reasonOf(run(here, choosePrivacyItem, input))).toBe('privacy_item_hidden');
    await run(exec, choosePrivacyItem, input);
    await eraseNow(requestId);
    expect(await rowsOf('activities', 'id', away)).toEqual([]);
  });

  it('about a file only its uploader can see is still made by who handles the request', async () => {
    const first = await customer({ gstin: false });
    await addPerson(first.account);
    const teleCaller = await createTestPrincipal('tele_caller_cc', [1]);
    const upload = await file('customer_document', 'scan.pdf', first.account, teleCaller.id);
    const requestId = await inHand('erasure', contact(first.person));
    const items = await itemsOf(requestId);
    // Its name is the uploader's alone to read; who that is, is told, to ask them.
    const [who] = await asMigrator(
      (m) =>
        m<
          { name: string }[]
        >`select display_name as name from principals where id = ${teleCaller.id}`,
    );
    expect(items).toMatchObject([
      { kind: 'upload', recordId: upload, closed: 'uploader', uploadedBy: who?.name, text: null },
    ]);
    // Not of a company the caller does not work in: that stays with someone who does.
    expect(
      await reasonOf(
        run(await createTestPrincipal('executive', [2]), choosePrivacyItem, {
          entityId: 2,
          requestId,
          kind: 'upload',
          recordIds: [upload],
          choice: 'erase',
        }),
      ),
    ).toBe('privacy_request_missing');
    for (const item of items) await choose(requestId, item, 'erase');
    await eraseNow(requestId);
    expect(await gone([upload])).toEqual([upload]);
  });

  it('about a customer joined away with no company left of its own is made on the one it is part of', async () => {
    const mark = testTag(10);
    const into = await customer();
    const away = await customer({ personName: `Ramesh ${mark}`, entityId: 2 });
    const stays = await addPerson(away.account);
    await asMigrator(
      (m) =>
        m`update accounts set name = ${`Ramesh ${mark} and family`} where id = ${away.account}`,
    );
    await join(into.account, away.account);
    expect(await rowsOf('account_entities', 'account_id', away.account)).toEqual([]);
    const requestId = await inHand('erasure', contact(away.person));
    const items = (await itemsOf(requestId)).filter((i) => i.kind === 'customer');
    expect(items).toMatchObject([
      {
        recordId: away.account,
        closed: 'joined',
        text: null,
        namesAsker: true,
        customer: { id: into.account, name: into.name },
      },
    ]);
    for (const item of await itemsOf(requestId)) await choose(requestId, item, 'erase');
    await eraseNow(requestId);
    expect((await accounts(away.account, into.account)).map((a) => a.name)).toEqual([
      stays.name,
      into.name,
    ]);
    expect(await placesOf([`Ramesh ${mark}`])).toEqual([]);
  });
});

describe('the asker’s own copy on a customer others share', () => {
  it('holds what is shown to be theirs, and nothing that only may be', async () => {
    const f = await family();
    const site = await siteOf(f.first.account, `Shared well ${testTag(10)}`);
    const claim = await claimOf(f.first.account);
    const copy = await copyOf(contact(f.asks.person));
    const text = JSON.stringify(copy);
    // The chat, the call, the note and the task that are theirs, with the lead made with them.
    expect(copy.leads).toHaveLength(1);
    expect(copy.sites).toHaveLength(1);
    expect((copy.timeline ?? []).map((t) => t.note)).toEqual([`Asked for a loan ${f.mark}`]);
    expect((copy.tasks ?? []).map((t) => t.title)).toEqual([`Call back ${f.mark}`]);
    expect((copy.messages ?? []).map((m) => m.text)).toEqual([`My roof ${f.mark}`]);
    // What nothing shows to be anyone's: the note, the task, the bill, the claim and the later place.
    for (const words of [f.words, 'Send the brochure', '4321', 'Shared well', 'No water flow']) {
      expect(text, words).not.toContain(words);
    }
    expect(copy.documents ?? []).toEqual([]);
    expect(copy.warranty_claims ?? []).toEqual([]);
    // The customer itself is the family's, and the other person's name, number and words are theirs.
    expect(copy.customers).toEqual([]);
    for (const value of [...theirValues(f.stays), 'Her message', f.first.gstin]) {
      expect(text, value).not.toContain(value);
    }
    expect([site, claim]).toHaveLength(2);
  });

  it('holds what came from the customer that was theirs alone, by the join', async () => {
    const [top, own] = [await customer(), await customer()];
    const mark = testTag(10);
    await note(own.account, `Came by train ${mark}`);
    await paper(own.account, `${mark}.pdf`, '8765');
    await claimOf(own.account);
    await note(top.account, 'Has two fields');
    await paper(top.account, 'land.pdf', '1111');
    await claimOf(top.account);
    await join(top.account, own.account);
    await note(top.account, 'Wants a visit on Monday');
    const copy = await copyOf(contact(own.person));
    expect((copy.timeline ?? []).flatMap((t) => (t.note === null ? [] : [t.note]))).toEqual([
      `Came by train ${mark}`,
    ]);
    expect((copy.documents ?? []).flatMap((d) => ('lastFour' in d ? [d.lastFour] : []))).toEqual([
      '8765',
    ]);
    expect(copy.warranty_claims).toHaveLength(1);
    expect(copy.leads).toHaveLength(1);
    expect(copy.sites).toHaveLength(1);
    const text = JSON.stringify(copy);
    for (const words of ['Has two fields', 'Monday', '1111', top.personName, top.gstin, top.name]) {
      expect(text, words).not.toContain(words);
    }
  });

  it('holds no chat or call on a number the family shares, whoever it was typed for', async () => {
    const first = await customer();
    const asks = await someone(first);
    const stays = await addPerson(first.account, { phone: asks.phone });
    const words = testTag(10);
    await chat(first.account, asks, `Family words ${words}`, first.lead);
    await call(first.lead, asks.phoneId, `Family call ${words}`);
    // The same with a number of one person's alone, which is all in their copy.
    const alone = await customer();
    await addPerson(alone.account);
    await chat(alone.account, await someone(alone), 'Alone', alone.lead);
    await call(alone.lead, (await someone(alone)).phoneId, 'Alone');
    const whole = await copyOf(contact(alone.person));
    expect(whole.messages).toHaveLength(1);
    expect(whole.calls).toHaveLength(1);
    for (const who of [asks, stays]) {
      const copy = await copyOf(contact(who.person));
      expect(JSON.stringify(copy)).not.toContain(words);
      expect(copy.messages ?? []).toEqual([]);
      expect(copy.calls ?? []).toEqual([]);
    }
    expect((await copyOf(contact(asks.person))).leads).toHaveLength(1);
    expect((await copyOf(contact(stays.person))).leads).toEqual([]);
  });

  it.each([
    ['none of a number somebody of another customer has too', true],
    ['all of a number that is theirs alone', false],
  ])('holds, on their own customer, %s', async (_, shared) => {
    const [mine, hers] = [await customer(), await customer()];
    const asks = await someone(mine);
    await addPerson(hers.account, shared ? { phone: asks.phone } : {});
    const words = testTag(10);
    const sent = await chat(mine.account, asks, `Whose words ${words}`, mine.lead);
    await call(mine.lead, asks.phoneId, `Whose call ${words}`);
    const so = await order(mine.account, mine.lead, mine.site);
    const project = await signedProject(mine.account, so.id, mine.personName);
    await sentPaper(project, mine.account, sent.id, '6422');
    const n = shared ? 0 : 1;
    for (const subject of [contact(asks.person), { kind: 'lead', id: mine.lead }]) {
      const copy = await copyOf(subject);
      const text = JSON.stringify(copy);
      expect(text.includes(words), subject.kind).toBe(!shared);
      expect(text.includes('6422'), subject.kind).toBe(!shared);
      expect(copy.messages, subject.kind).toHaveLength(n);
      expect(copy.calls, subject.kind).toHaveLength(n);
      expect(copy.leads, subject.kind).toHaveLength(1);
    }
  });

  it('gives a chat on a number they share with somebody of another customer to neither', async () => {
    const [mine, hers] = [await customer(), await customer()];
    const asks = await someone(mine);
    const other = await addPerson(hers.account, { phone: asks.phone });
    const words = testTag(10);
    // On a customer the asker is not a person of: only the number could say whose it is.
    await chat(hers.account, asks, `Not on theirs ${words}`);
    for (const who of [asks, other]) {
      expect(JSON.stringify(await copyOf(contact(who.person)))).not.toContain(words);
    }
    // Alone on the number, it is theirs.
    const alone = await customer();
    await chat(hers.account, await someone(alone), `Alone ${words}`);
    expect(JSON.stringify(await copyOf(contact(alone.person)))).toContain(`Alone ${words}`);
  });

  it('holds nothing told apart by a name two people of the customer both have', async () => {
    const name = `Ram Lal ${testTag(10)}`;
    const first = await customer({ personName: name });
    const second = await addPerson(first.account, { name });
    const words = testTag(10);
    await note(first.account, `${name} rang ${words}`);
    const so = await order(first.account, first.lead, first.site);
    await signedProject(first.account, so.id, name);
    for (const who of [first.person, second.person]) {
      const copy = await copyOf(contact(who));
      expect(JSON.stringify(copy)).not.toContain(words);
      expect(copy.signatures ?? []).toEqual([]);
    }
    expect((await copyOf(contact(first.person))).orders).toHaveLength(1);
    expect((await copyOf(contact(second.person))).orders).toEqual([]);
  });

  it('holds the signature that bears their name, and no identity paper of their project', async () => {
    const first = await customer();
    const other = await addPerson(first.account);
    const so = await order(first.account, first.lead, first.site);
    const project = await signedProject(first.account, so.id, first.personName);
    await sign(project, other.name);
    await paper(first.account, 'connection.pdf', '2468', project);
    const copy = await copyOf(contact(first.person));
    expect((copy.signatures ?? []).map((s) => s.signer)).toEqual([first.personName]);
    expect(copy.projects).toHaveLength(1);
    expect(JSON.stringify(copy)).not.toContain('2468');
    expect(JSON.stringify(copy)).not.toContain(other.name);
  });

  it('holds nothing of a company the case is not of', async () => {
    const first = await customer();
    await addPerson(first.account);
    const there = await customer({ entityId: 2, personName: first.personName, phone: first.phone });
    await addPerson(there.account);
    // The one person, on a shared customer of each company.
    await asMigrator(
      (m) => m`insert into account_contacts (account_id, contact_id, role, created_by, created_at)
        select ${there.account}, ${first.person}, 'family', ${exec.id}, created_at
          from accounts where id = ${there.account}`,
    );
    const copy = await copyOf(contact(first.person));
    expect(copy.leads).toHaveLength(1);
    expect(copy.sites).toHaveLength(1);
    expect(JSON.stringify(copy)).not.toContain(there.name);
  });
});

describe('another person’s copy', () => {
  it('holds no chat, call or enquiry on a number of somebody else', async () => {
    const own = await customer();
    const elsewhere = await customer();
    const who = await someone(elsewhere);
    const words = testTag(10);
    await chat(own.account, who, `From another ${words}`);
    await call(own.lead, who.phoneId, `Another ${words}`);
    const mine = await note(own.account, 'Mine alone');
    const copy = await copyOf(contact(own.person));
    expect(JSON.stringify(copy)).not.toContain(words);
    expect(copy.calls ?? []).toEqual([]);
    expect(copy.messages ?? []).toEqual([]);
    expect(copy.timeline).toHaveLength(1);
    expect(mine).toBeDefined();
  });

  it('holds nothing of a person erased before, whose customer was joined into theirs', async () => {
    const [stays, asked] = [await customer(), await customer()];
    const so = await order(asked.account, asked.lead, asked.site);
    await setOrder(so.id, 'dispatched');
    await join(stays.account, asked.account);
    await erase(contact(asked.person));
    const copy = await copyOf(contact(stays.person));
    const text = JSON.stringify(copy);
    // The law keeps the order, its place and the customer's name: none of it is this person's.
    for (const value of [asked.name, asked.gstin, so.no]) expect(text).not.toContain(value);
    expect((copy.customers ?? []).map((c) => c.name)).toEqual([stays.name]);
    expect(copy.leads).toHaveLength(1);
    expect(copy.sites).toHaveLength(1);
  });
});

/** An enquiry passed to a colleague with these words. */
async function passed(leadId: string, words: string): Promise<string> {
  const id = newId();
  await asMigrator(
    (
      m,
    ) => m`insert into inbox_items (id, entity_id, kind, assignee_id, subject_type, subject_id, segment, note, created_by)
      values (${id}, 1, 'routed_work', ${exec.id}, 'opportunity', ${leadId}, 'farmer_pumps', ${words}, ${exec.id})`,
  );
  return id;
}

// The first review's findings, each against what the case says and what the database shows.
describe('what is written while an order is waited for', () => {
  it('goes with the rest when the customer is the asker’s alone, and is counted', async () => {
    const own = await customer();
    const so = await order(own.account, own.lead, own.site);
    const answer = await erase(contact(own.person));
    const mark = testTag(10);
    await note(own.account, `${own.personName} on ${own.phone} ${mark}`);
    await siteOf(own.account, `Second well ${mark}`);
    const filed = await paper(own.account, `${mark}.pdf`, '2468');
    const upload = await file('customer_document', `${mark} scan.pdf`, own.account);
    const again = await lead(own.account);
    await task(own.account, `Deliver ${mark}`, again);
    // Nothing to do on the case yet: the order is still open.
    expect(await itemsOf(answer.id)).toEqual([]);
    expect(await reasonOf(eraseNow(answer.id))).toBe('privacy_orders_under_way');
    await setOrder(so.id, 'cancelled');
    const page = await pageOf(answer.id);
    expect(page.items).toEqual([]);
    expect(page.own).toEqual(
      expect.arrayContaining(
        ['lead', 'site', 'note', 'task', 'document', 'upload'].map((kind) => ({ kind, count: 1 })),
      ),
    );
    const { erasure } = await eraseNow(answer.id);
    expect(await placesOf([...valuesOf(own), mark])).toEqual([]);
    expect((await gone([filed.file, upload])).length).toBe(2);
    expect(await rowsOf('identity_documents', 'document_id', filed.id)).toEqual([]);
    // What went before and what went now, each once.
    expect(erasure.erased).toMatchObject({
      people: 1,
      phones: 1,
      customers: 1,
      leads: 2,
      sites: 2,
      notes: 1,
      documents: 1,
      files: 4,
    });
  });

  it('is asked about on a customer others share, but what is shown to be somebody’s', async () => {
    const first = await customer({ gstin: false });
    const asks = await someone(first);
    const stays = await addPerson(first.account);
    const so = await order(first.account, first.lead, first.site);
    const before = await note(first.account, `Gate is on the left ${testTag(10)}`);
    const answer = await erase(contact(asks.person), 'keep');
    const told = answer.kept.find((k) => k.record === 'notes');
    expect(told).toEqual({ record: 'notes', count: 1, reason: 'may_be_others' });

    const mark = testTag(10);
    const free = await note(first.account, `${asks.name} wants it soon ${mark}`);
    const filed = await paper(first.account, 'card.pdf', '8642');
    const mine = await note(first.account, `About the order ${mark}`, first.lead);
    const hers = await chat(first.account, stays, 'Her message');
    expect(await itemsOf(answer.id)).toEqual([]);
    await setOrder(so.id, 'cancelled');
    // Not what was asked about before, nor what is hers by her number; the asker's own enquiry
    // makes its note theirs.
    const items = await itemsOf(answer.id);
    expect(lines(items)).toEqual([`document:${filed.id}`, `note:${free}`]);
    expect((await pageOf(answer.id)).own).toEqual([{ kind: 'note', count: 1 }]);
    expect(await reasonOf(eraseNow(answer.id))).toBe('privacy_erasure_choices_missing');
    expect(await rowsOf('activities', 'id', mine)).toHaveLength(1);
    for (const item of items)
      await choose(answer.id, item, item.kind === 'note' ? 'erase' : 'keep');
    // Something more since the question was read is asked about as well.
    const seen = await seenNow(answer.id);
    const later = await note(first.account, 'Wants a visit on Monday');
    expect(await reasonOf(eraseSeen(answer.id, seen))).toBe('privacy_erasure_choices_missing');
    for (const item of await itemsOf(answer.id))
      if (item.recordId === later) await choose(answer.id, item, 'keep');
    expect(await reasonOf(eraseSeen(answer.id, seen))).toBe('privacy_erasure_changed');

    const { erasure } = await eraseNow(answer.id);
    expect(await placesOf([mark])).toEqual([]);
    expect(await rowsOf('activities', 'id', before)).toHaveLength(1);
    expect(await rowsOf('activities', 'id', later)).toHaveLength(1);
    expect(await gone([filed.file, hers.file])).toEqual([]);
    expect(erasure.waiting).toEqual([]);
    expect(erasure.kept).toContainEqual({ record: 'notes', count: 2, reason: 'may_be_others' });
    expect(erasure.kept).toContainEqual({ record: 'documents', count: 1, reason: 'may_be_others' });
    expect(erasure.kept.filter((k) => k.record === 'shared_customer')).toHaveLength(1);
  });

  it('is asked about when somebody was added to a customer that was theirs alone', async () => {
    const own = await customer();
    const so = await order(own.account, own.lead, own.site);
    const answer = await erase(contact(own.person));
    const added = await addPerson(own.account);
    const free = await note(own.account, 'Wants it by Monday');
    await setOrder(so.id, 'cancelled');
    const items = await itemsOf(answer.id);
    expect(lines(items)).toEqual([`note:${free}`]);
    for (const item of items) await choose(answer.id, item, 'keep');
    const { erasure } = await eraseNow(answer.id);
    expect(await rowsOf('activities', 'id', free)).toHaveLength(1);
    expect(await accounts(own.account)).toMatchObject([
      { name: added.name, gstin: null, anonymised: false },
    ]);
    expect(await placesOf(valuesOf(own))).toEqual([]);
    expect(erasure.kept).toContainEqual({ record: 'notes', count: 1, reason: 'may_be_others' });
  });

  it('is asked about once, though a second order is waited for after the first', async () => {
    const [stays, own] = [await customer(), await customer()];
    const [one, two] = [
      await order(own.account, own.lead, null),
      await order(own.account, await lead(own.account), own.site),
    ];
    await join(stays.account, own.account);
    const answer = await erase(contact(own.person), 'keep');
    const free = await note(stays.account, 'Wants it by Monday');
    await setOrder(one.id, 'cancelled');
    for (const item of await itemsOf(answer.id)) await choose(answer.id, item, 'keep');
    expect((await eraseNow(answer.id)).erasure.waiting.length).toBeGreaterThan(0);
    await setOrder(two.id, 'cancelled');
    expect(await itemsOf(answer.id)).toEqual([]);
    const { erasure } = await eraseNow(answer.id);
    expect(erasure.waiting).toEqual([]);
    expect(await rowsOf('activities', 'id', free)).toHaveLength(1);
    expect(erasure.kept).toContainEqual({ record: 'notes', count: 1, reason: 'may_be_others' });
  });
});

describe('the customer’s page while an order is waited for', () => {
  it.each([
    ['their own', false],
    ['somebody else’s that theirs was joined into', true],
  ])('says so on %s, and on no other', async (_, joined) => {
    const [stays, own, apart] = [await customer(), await customer(), await customer()];
    const so = await order(own.account, own.lead, own.site);
    if (joined) await join(stays.account, own.account);
    const on = joined ? stays.account : own.account;
    const says = async (accountId: string) =>
      (await asPrincipal(exec, (ctx) => loadAccount360(ctx, { accountId, entityId: ENTITY })))
        .erasureWaits;
    expect(await says(on)).toBe(false);
    const answer = await erase(contact(own.person), 'keep');
    expect(await says(on)).toBe(true);
    expect(await says(apart.account)).toBe(false);
    await setOrder(so.id, 'cancelled');
    // Not only until the order closes: until the case has been gone through again.
    expect(await says(on)).toBe(true);
    await eraseNow(answer.id);
    if (joined) expect(await says(on)).toBe(false);
  });
});

describe('a paper of the asker’s that the law keeps', () => {
  it.each([
    ['on their own customer', false],
    ['on their customer, joined into another’s', true],
  ])('is told as kept, %s', async (_, joined) => {
    const [stays, own] = [await customer(), await customer()];
    await claimOf(own.account);
    const filed = await paper(own.account, 'card.pdf', '8642');
    if (joined) await join(stays.account, own.account);
    const answer = await erase(contact(own.person));
    expect(await gone([filed.file])).toEqual([]);
    expect(await rowsOf('identity_documents', 'document_id', filed.id)).toHaveLength(1);
    expect(answer.kept).toContainEqual({ record: 'documents', count: 1, reason: 'tax_records' });
  });
});

describe('a choice about a record that changed since', () => {
  /** Asked about, chosen to go, then changed: there is no choice about it any more. */
  async function changed(requestId: string, id: string, change: () => Promise<unknown>) {
    const choiceOf = async () => (await itemsOf(requestId)).find((i) => i.recordId === id)?.choice;
    for (const item of await itemsOf(requestId)) await choose(requestId, item, 'erase');
    expect(await choiceOf()).toBe('erase');
    const seen = await seenNow(requestId);
    await change();
    expect(await choiceOf()).toBeNull();
    expect(await reasonOf(eraseSeen(requestId, seen))).toBe('privacy_erasure_choices_missing');
  }

  it('is asked for again: a family’s chat, a place, a task and the customer’s name', async () => {
    const first = await customer({ personName: `Ramesh ${testTag(10)}` });
    const asks = await someone(first);
    const stays = await addPerson(first.account, { phone: asks.phone });
    const shared = await chat(first.account, asks, 'Please send the price');
    const site = await siteOf(first.account, 'By the temple');
    const theirLead = await lead(first.account);
    const called = await task(first.account, 'Call back', theirLead);
    const requestId = await inHand('erasure', contact(asks.person));
    await changed(requestId, shared.id, () =>
      asMigrator(async (m) => {
        await m`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind,
                                               provider_message_id, body_masked)
          values (${newId()}, 1, ${shared.id}, 'inbound', 'text', ${`wamid.${newId()}`}, 'My new address')`;
        await m`update whatsapp_threads set last_inbound_at = now() where id = ${shared.id}`;
      }),
    );
    await changed(requestId, site, () =>
      asMigrator((m) => m`update customer_sites set address = 'Her new house' where id = ${site}`),
    );
    await changed(requestId, called, () =>
      asMigrator((m) => m`update tasks set title = 'Call Sunita' where id = ${called}`),
    );
    await changed(requestId, first.account, () =>
      asMigrator((m) => m`update accounts set name = 'Krishi Farm' where id = ${first.account}`),
    );
    await changed(requestId, theirLead, () =>
      asMigrator(
        (
          m,
        ) => m`insert into lead_qualifications (opportunity_id, entity_id, discom_consumer_no, updated_by)
          values (${theirLead}, 1, 'K-1200-77', ${exec.id})`,
      ),
    );
    expect(await rowsOf('contact_phones', 'contact_id', stays.person)).toHaveLength(1);
  });

  it('stands when only its day of work changed', async () => {
    const f = await family();
    const requestId = await inHand('erasure', contact(f.asks.person));
    for (const item of await itemsOf(requestId)) await choose(requestId, item, 'keep');
    await asMigrator(async (m) => {
      await m`update tasks set due_at = now() + interval '1 day', updated_by = ${exec.id} where id = ${f.free.task}`;
      await m`update opportunities set updated_by = ${exec.id} where id = ${f.theirLead}`;
    });
    expect((await itemsOf(requestId)).filter((i) => i.choice === null)).toEqual([]);
    await eraseNow(requestId);
  });
});

describe('a customer’s name and GSTIN', () => {
  it('is asked about for its GSTIN, and for one part of the asker’s name', async () => {
    const mark = testTag(10);
    const first = await customer({ personName: `Ramesh ${mark}` });
    const farm = `Ramesh Krishi Farm ${testTag(6)}`;
    await asMigrator((m) => m`update accounts set name = ${farm} where id = ${first.account}`);
    const stays = await addPerson(first.account);
    const held = await trail(first.account, { name: farm });
    const requestId = await inHand('erasure', contact(first.person));
    const items = await itemsOf(requestId);
    expect(items).toMatchObject([{ kind: 'customer', recordId: first.account, namesAsker: true }]);
    // Its GSTIN alone is enough, and so is the name alone.
    await asMigrator((m) => m`update accounts set gstin = null where id = ${first.account}`);
    expect(lines(await itemsOf(requestId))).toEqual([`customer:${first.account}`]);
    await asMigrator(
      (m) =>
        m`update accounts set name = 'Krishi Farm', gstin = ${first.gstin} where id = ${first.account}`,
    );
    expect(await itemsOf(requestId)).toMatchObject([{ kind: 'customer', namesAsker: false }]);
    await asMigrator((m) => m`update accounts set gstin = null where id = ${first.account}`);
    expect(await itemsOf(requestId)).toEqual([]);
    await asMigrator(
      (m) =>
        m`update accounts set name = ${farm}, gstin = ${first.gstin} where id = ${first.account}`,
    );
    for (const item of await itemsOf(requestId)) await choose(requestId, item, 'erase');
    await eraseNow(requestId);
    expect(await accounts(first.account)).toMatchObject([{ name: stays.name, gstin: null }]);
    expect(await placesOf([farm, first.gstin])).toEqual([]);
    expect(await rowsOf('audit_logs', 'id', held)).toHaveLength(1);
  });

  it('is not asked about when the customer was somebody else’s before the asker’s was joined in', async () => {
    const [stays, own] = [await customer(), await customer()];
    await join(stays.account, own.account);
    expect(await itemsOf(await inHand('erasure', contact(own.person)))).toEqual([]);
  });
});

describe('one part of a name', () => {
  /** Two people of one surname, and an enquiry shown to be each one's. */
  async function two() {
    const [family, his, hers] = [testTag(8), `Ram${testTag(6)}`, `Sun${testTag(6)}`];
    const [stays, own] = [
      await customer({ personName: `${hers} ${family}` }),
      await customer({ personName: `${his} ${family}` }),
    ];
    await join(stays.account, own.account);
    return { stays, own, family, his, hers };
  }

  it('raises the question where one of them alone bears it, and never settles it', async () => {
    const f = await two();
    const [aboutHim, aboutHer] = [
      await note(f.stays.account, `${f.his} will pay`, f.stays.lead),
      await note(f.stays.account, `Give the keys to ${f.hers}ji`, f.own.lead),
    ];
    // The surname is both of theirs, and a name inside a longer word is not a name.
    await note(f.stays.account, `The ${f.family} house`, f.stays.lead);
    await note(f.stays.account, `At ${f.his}pura`, f.stays.lead);
    const free = await note(f.stays.account, `${f.his} came by`);
    const items = await itemsOf(await inHand('erasure', contact(f.own.person)));
    expect(lines(items)).toEqual([`note:${aboutHim}`, `note:${aboutHer}`, `note:${free}`].sort());
    expect(items.find((i) => i.recordId === aboutHim)?.namesAsker).toBe(true);
    expect(items.find((i) => i.recordId === aboutHer)?.namesAsker).toBe(false);
  });

  it('of three letters raises none', async () => {
    const [stays, own] = [await customer(), await customer({ personName: `Ram ${testTag(8)}` })];
    await join(stays.account, own.account);
    await note(stays.account, 'Ram will pay', stays.lead);
    expect(await itemsOf(await inHand('erasure', contact(own.person)))).toEqual([]);
  });

  it('blanks no row that holds it alone', async () => {
    const f = await two();
    const row = await trail(f.stays.account, { note: `${f.his} will pay` });
    const before = await rowsOf('audit_logs', 'id', row);
    await erase(contact(f.own.person), 'keep');
    expect(await rowsOf('audit_logs', 'id', row)).toEqual(before);
  });
});

describe('a short name', () => {
  it('empties the rows that hold it as a word, and none that holds it inside one', async () => {
    const ali = await customer({ personName: 'Ali' });
    const ravi = await customer({ personName: 'Ravi' });
    await addPerson(ali.account);
    await addPerson(ravi.account);
    const kept = [
      await trail(ali.account, { address: 'Vaishali Nagar' }),
      await trail(ali.account, { body: 'Quality report' }),
      await trail(ravi.account, { body: 'Yatra visit' }),
    ];
    const taken = [
      await trail(ali.account, { person: 'Ali' }),
      await trail(ali.account, { body: 'Send it to\nAli, at once' }),
      await trail(ravi.account, { body: 'Ask Raviji first' }),
    ];
    const job = newId();
    const sheet = await file('import', 'leads.csv');
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into import_jobs (id, entity_id, kind, file_id, format, columns_json, created_by)
          values (${job}, 1, 'accounts', ${sheet}, 'csv', '[]'::jsonb, ${exec.id})`;
        for (const [n, village] of ['Vaishali Nagar', 'Ali'].entries())
          await tx`insert into import_rows (job_id, entity_id, row_no, raw_json, state, created_type, created_id, created_by)
            values (${job}, 1, ${n + 1}, ${tx.json({ village })}, 'committed', 'account_link', ${ali.account}, ${exec.id})`;
      }),
    );
    const read = (ids: string[]) => Promise.all(ids.map((id) => rowsOf('audit_logs', 'id', id)));
    const [before, was] = [await read(kept), await read(taken)];
    await erase(contact(ali.person), 'keep');
    await erase(contact(ravi.person), 'keep');
    expect(await read(kept)).toEqual(before);
    for (const [i, row] of (await read(taken)).entries()) expect(row).not.toEqual(was[i]);
    const rows = await asMigrator(
      (m) => m<{ raw: unknown }[]>`
        select raw_json as raw from import_rows where job_id = ${job} order by row_no`,
    );
    expect(rows.map((x) => x.raw)).toEqual([{ village: 'Vaishali Nagar' }, {}]);
  });
});

describe('what the answer counts', () => {
  it('each kind the case asked about, when it is erased', async () => {
    const f = await family();
    const words = await passed(f.first.lead, `Speak slowly ${f.mark}`);
    const answer = await erase(contact(f.asks.person), 'erase');
    expect(await rowsOf('inbox_items', 'id', words)).toMatchObject([{ row: { note: null } }]);
    expect(answer.erased).toMatchObject({
      tasks: 2,
      chats: 1,
      calls: 2,
      enquiry_notes: 1,
      notes: 2,
    });
  });

  it('a claim that may be theirs, when it names them', async () => {
    const first = await customer();
    await addPerson(first.account);
    const [names, plain] = [newId(), newId()];
    await asMigrator(async (m) => {
      for (const [id, fault] of [
        [names, `${first.personName} says no water flows`],
        [plain, 'No water flow'],
      ] as const)
        await m`insert into warranty_claims (id, entity_id, claim_no, account_id, reported_fault, state, created_by)
          values (${id}, 1, ${`JE/${id}`}, ${first.account}, ${fault}, 'raised', ${exec.id})`;
    });
    const answer = await erase(contact(first.person), 'keep');
    expect(answer.kept.filter((k) => k.record === 'warranty_claims')).toEqual([
      { record: 'warranty_claims', count: 1, reason: 'may_be_others' },
    ]);
  });

  it('a person once, though they have two cases', async () => {
    const own = await customer();
    const [one, two] = [
      await inHand('erasure', contact(own.person)),
      await inHand('erasure', contact(own.person)),
    ];
    expect((await eraseNow(one)).erasure.erased).toMatchObject({
      people: 1,
      customers: 1,
      leads: 1,
    });
    expect((await eraseNow(two)).erasure.erased).toMatchObject({
      people: 0,
      customers: 0,
      leads: 0,
      sites: 0,
    });
  });
});

describe('a copy that leaves something out', () => {
  it('says so, and one that holds everything does not', async () => {
    const [first, alone] = [await customer(), await customer()];
    await addPerson(first.account);
    await note(first.account, 'Gate is on the left');
    expect((await copyOf(contact(first.person))).leftOut).toBe(true);
    expect((await copyOf(contact(alone.person))).leftOut).toBe(false);
  });

  it('holds no note and no task of a person erased before, on the enquiry they had', async () => {
    const [stays, asked] = [await customer(), await customer()];
    await join(stays.account, asked.account);
    const words = testTag(10);
    await note(stays.account, `Kept for the other ${words} ${stays.personName}`, asked.lead);
    await task(stays.account, `Kept as well ${words} ${stays.personName}`, asked.lead);
    await erase(contact(asked.person), 'keep');
    expect(await placesOf([words])).toEqual(
      expect.arrayContaining(['activities.body', 'tasks.title']),
    );
    const copy = await copyOf(contact(stays.person));
    expect(JSON.stringify(copy)).not.toContain(words);
    expect(copy.leftOut).toBe(true);
  });

  it('holds no note and no task that name somebody else, on the person’s own enquiry', async () => {
    const [stays, asked] = [await customer(), await customer()];
    await join(stays.account, asked.account);
    const [words, own] = [testTag(10), testTag(10)];
    await note(stays.account, `${stays.personName} will pay ${words}`, asked.lead);
    await task(stays.account, `Call ${stays.personName} ${words}`, asked.lead);
    await note(stays.account, `Wants it by Monday ${own}`, asked.lead);
    const copy = await copyOf(contact(asked.person));
    expect(JSON.stringify(copy)).toContain(own);
    expect(JSON.stringify(copy)).not.toContain(words);
    expect(copy.leftOut).toBe(true);
  });
});

/**
 * `work` run while somebody else dispatches the order on a connection of their own, which commits
 * only once `work` waits for it.
 */
async function whileDispatching<T>(orderId: string, work: () => Promise<T>): Promise<T> {
  const running: Promise<PromiseSettledResult<T>[]>[] = [];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`update sales_orders set state = 'dispatched', updated_by = ${exec.id} where id = ${orderId}`;
      running.push(Promise.allSettled([work()]));
      for (let tries = 0; ; tries += 1) {
        const [row] = await tx<{ waits: boolean }[]>`
          select exists (select 1 from pg_stat_activity a
                          where pg_backend_pid() = any (pg_blocking_pids(a.pid))) as waits`;
        if (row?.waits === true) break;
        if (tries === 200) throw new Error('nothing waited for the order');
        await new Promise((r) => setTimeout(r, 50));
      }
    }),
  );
  const [end] = (await Promise.all(running)).flat();
  if (end?.status !== 'fulfilled') throw end?.reason;
  return end.value;
}

describe('an order dispatched at the same moment', () => {
  it('keeps the name and GSTIN of its buyer at the erasure, and tells it', async () => {
    const own = await customer();
    const so = await order(own.account, own.lead, own.site);
    const requestId = await inHand('erasure', contact(own.person));
    const { erasure } = await whileDispatching(so.id, () => eraseNow(requestId));
    expect(await accounts(own.account)).toMatchObject([{ name: own.name, gstin: own.gstin }]);
    expect(erasure.kept).toContainEqual({ record: 'customer', count: 1, reason: 'tax_records' });
    expect(erasure.waiting).toEqual([]);
  });

  it('keeps them when what is left is erased, of two orders one cancelled before', async () => {
    const own = await customer();
    const cancelled = await order(own.account, own.lead, own.site);
    const so = await order(own.account, await lead(own.account, own.site), own.site);
    const answer = await erase(contact(own.person));
    await setOrder(cancelled.id, 'cancelled');
    const { erasure } = await whileDispatching(so.id, () => eraseNow(answer.id));
    expect(await accounts(own.account)).toMatchObject([{ name: own.name, gstin: own.gstin }]);
    expect(erasure.kept).toContainEqual({ record: 'customer', count: 1, reason: 'tax_records' });
    expect(erasure.waiting).toEqual([]);
  });
});

describe('a note chosen to be erased that holds a telephone number', () => {
  const addTo = (account: string, body: string) =>
    run(exec, addNote, { entityId: ENTITY, accountId: account, body });

  it('leaves no word of it in the audit trail, before an order closes or after', async () => {
    const first = await customer({ gstin: false });
    const stays = await addPerson(first.account);
    const so = await order(first.account, first.lead, first.site);
    const [early, late] = [testTag(10), testTag(10)];
    const words = (mark: string) => [
      // Somebody's number and no name, one with the asker's name too, and one with neither.
      `Call ${testPhone()} after the rain ${mark}`,
      `${first.personName} is on ${testPhone()} ${mark}`,
      `Call ${stays.phone} for the keys ${mark}`,
      `Rings after six ${mark}`,
    ];
    for (const body of words(early)) await addTo(first.account, body);
    // Another's note of the same moment as none of them, which is chosen to stay.
    await addTo(first.account, 'The gate is blue');
    const pick = (i: PrivacyItemDto) =>
      i.kind === 'note' && i.text !== 'The gate is blue' ? 'erase' : 'keep';
    const answer = await erase(contact(first.person), pick);
    expect(await placesOf([early])).toEqual([]);

    for (const body of words(late)) await addTo(first.account, body);
    await setOrder(so.id, 'cancelled');
    for (const item of await itemsOf(answer.id)) await choose(answer.id, item, 'erase');
    await eraseNow(answer.id);
    expect(await placesOf([late])).toEqual([]);
    expect(
      await asMigrator(
        (m) => m`select 1 from audit_logs
                  where command = 'crm.note.add' and input_json ->> 'accountId' = ${first.account}
                    and input_json ->> 'body' = 'The gate is blue'`,
      ),
    ).toHaveLength(1);
  });

  it('leaves the row of a kept note whole, though both say the same', async () => {
    const first = await customer({ gstin: false });
    await addPerson(first.account);
    const words = `No answer ${testTag(10)}`;
    await addTo(first.account, words);
    await addTo(first.account, words);
    let chosen = 0;
    const answer = await erase(contact(first.person), (i) =>
      i.kind === 'note' && i.text === words && (chosen += 1) === 1 ? 'erase' : 'keep',
    );
    expect(answer.id).not.toBe('');
    expect(chosen).toBe(2);
    expect(
      await asMigrator(
        (m) => m`select 1 from audit_logs
                  where command = 'crm.note.add' and input_json ->> 'body' = ${words}`,
      ),
    ).toHaveLength(1);
  });
});

describe('an order that comes while the question is open', () => {
  it('is said before the erasure, though it is the other person’s and nothing else changed', async () => {
    const mark = testTag(10);
    const first = await customer({ personName: `Prabhu ${mark}` });
    await asMigrator(
      (m) => m`update accounts set name = ${`Prabhu ${mark} farm`} where id = ${first.account}`,
    );
    await addPerson(first.account);
    const theirLead = await lead(first.account);
    const requestId = await inHand('erasure', contact(first.person));
    for (const item of await itemsOf(requestId))
      await choose(requestId, item, item.kind === 'lead' ? 'keep' : 'erase');
    const shown = await seenNow(requestId);
    const so = await order(first.account, theirLead, null);
    // The page said that the name goes; now it waits for this order.
    expect(await reasonOf(eraseSeen(requestId, shown))).toBe('privacy_erasure_changed');
    const page = await pageOf(requestId);
    expect(page.items.find((i) => i.kind === 'customer')?.order?.id).toBe(so.id);
    expect(seenOf(page).choices).toEqual(shown.choices);
    expect((await eraseNow(requestId)).erasure.waiting).toMatchObject([{ record: 'customer' }]);
  });
});

describe('what was written over while an order is waited for', () => {
  /** A customer others share and a place of theirs, given the erased person's name meanwhile. */
  async function renamed() {
    const [stays, own] = [await customer(), await customer()];
    const orders = [
      await order(own.account, own.lead, own.site),
      await order(own.account, await lead(own.account, own.site), own.site),
    ] as const;
    await join(stays.account, own.account);
    const answer = await erase(contact(own.person), 'keep');
    await run(exec, updateAccount, {
      entityId: ENTITY,
      accountId: stays.account,
      name: `${own.personName} and family`,
    });
    await run(exec, upsertSite, {
      entityId: ENTITY,
      accountId: stays.account,
      siteId: stays.site,
      type: 'borewell',
      address: `Behind the shop of ${own.personName}`,
    });
    await setOrder(orders[0].id, 'cancelled');
    return { stays, own, orders, requestId: answer.id };
  }

  it('is asked about again, and goes with its audit rows', async () => {
    const f = await renamed();
    const items = await itemsOf(f.requestId);
    expect(lines(items)).toEqual([`customer:${f.stays.account}`, `site:${f.stays.site}`]);
    for (const item of items) await choose(f.requestId, item, 'erase');
    await eraseNow(f.requestId);
    await setOrder(f.orders[1].id, 'cancelled');
    await eraseNow(f.requestId);
    expect(await accounts(f.stays.account)).toMatchObject([{ name: f.stays.personName }]);
    expect(await placesOf(valuesOf(f.own))).toEqual([]);
  });

  it('is asked about once when it is kept, though another order is still open', async () => {
    const f = await renamed();
    for (const item of await itemsOf(f.requestId)) await choose(f.requestId, item, 'keep');
    await eraseNow(f.requestId);
    await setOrder(f.orders[1].id, 'cancelled');
    expect(await itemsOf(f.requestId)).toEqual([]);
    const { erasure } = await eraseNow(f.requestId);
    expect(await accounts(f.stays.account)).toMatchObject([
      { name: `${f.own.personName} and family` },
    ]);
    for (const record of ['customer', 'sites'] as const)
      expect(erasure.kept).toContainEqual({ record, count: 1, reason: 'may_be_others' });
  });

  it('is asked about on a customer of their own too, at a place somebody else asked for', async () => {
    const own = await customer({ gstin: false });
    const so = await order(own.account, own.lead, own.site);
    // His son asks from his phone, and names a place.
    const sons = await arrives('website', { name: nameOf('Vikas'), phone: own.phone });
    const place = { entityId: ENTITY, accountId: own.account, type: 'borewell' };
    const { siteId } = await run<{ siteId: string }>(exec, upsertSite, {
      ...place,
      address: 'Lower field',
    });
    await asMigrator(
      (m) => m`update opportunities set site_id = ${siteId} where id = ${sons.leadId}`,
    );
    const answer = await erase(contact(own.person), 'keep');
    const address = `Behind the shop of ${own.personName}`;
    await run(exec, upsertSite, { ...place, siteId, address });
    await setOrder(so.id, 'cancelled');
    const items = await itemsOf(answer.id);
    expect(lines(items)).toEqual([`site:${siteId}`]);
    for (const item of items) await choose(answer.id, item, 'erase');
    await eraseNow(answer.id);
    expect(await placesOf(valuesOf(own))).toEqual([]);
  });
});

describe('a chat taken in late', () => {
  it('counts by the day it reached us, not the day its message was sent', async () => {
    const first = await customer({ gstin: false });
    await addPerson(first.account);
    const so = await order(first.account, first.lead, first.site);
    const answer = await erase(contact(first.person), 'keep');
    const late = await chat(
      first.account,
      { person: '', name: '', phone: `+91${testPhone()}`, phoneId: null },
      'Sent long before',
    );
    await asMigrator(
      (m) =>
        m`update whatsapp_threads set last_inbound_at = now() - interval '2 days' where id = ${late.id}`,
    );
    await setOrder(so.id, 'cancelled');
    expect(lines(await itemsOf(answer.id))).toEqual([`chat:${late.id}`]);
  });
});

describe('when an order an erasure waited for has closed', () => {
  /** A case long past its day, erased as far as its customer's open orders let it be. */
  async function waiting(orders = 1) {
    const own = await customer();
    const made = [];
    for (let i = 0; i < orders; i += 1)
      made.push(await order(own.account, await lead(own.account, own.site), own.site));
    const { id } = await run(exec, logPrivacyRequest, {
      entityId: ENTITY,
      kind: 'erasure',
      subject: contact(own.person),
      receivedOn: '2026-01-05',
      details: 'Asked by letter',
    });
    await run(exec, startPrivacyRequest, { entityId: ENTITY, requestId: id });
    expect(await listed(id)).toMatchObject({ waits: null, overdue: true });
    await eraseNow(id);
    return { own, id, orders: made.map((o) => o.id) as [string, ...string[]] };
  }

  /** The case as the list and as its own page say it, which is the same. */
  async function listed(id: string) {
    const [row, own] = await asPrincipal(exec, async (ctx) => {
      let cursor: string | undefined;
      for (;;) {
        const page = await listPrivacyRequests(ctx, { entityId: ENTITY, limit: 100, cursor });
        const found = page.items.find((r) => r.id === id);
        if (found !== undefined || page.nextCursor === null)
          return [found, await getPrivacyRequest(ctx, { entityId: ENTITY, requestId: id })];
        cursor = page.nextCursor;
      }
    });
    expect(own).toMatchObject({ waits: row?.waits, overdue: row?.overdue, dueOn: row?.dueOn });
    return row;
  }

  /** Someone on the staff, with their role in one company. */
  const staff = async (roleKey: RoleKey, entityId = ENTITY, status = 'active') =>
    (await createTestUser([{ entityId, roleKey }], { status })).id;

  /** Who the notice scan tells of the case now. */
  async function told(id: string): Promise<string[]> {
    const workers = principalFor('system:workers', [ENTITY], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
    const batch = await run<NoticeBatchDto>(workers, scanNotices, { entityId: ENTITY });
    const about = batch.notices.filter((n) => n.subjectId === id);
    for (const n of about) expect(n).toMatchObject({ type: 'erasure_ready', payload: {} });
    return about.map((n) => n.userId);
  }
  const counted = () => privacyRequestDueOn(istCalendarDate(new Date()));

  it.each(['cancelled', 'dispatched'] as const)(
    'tells whoever may finish it, once, and counts its day from there, when it is %s',
    async (how) => {
      const holders = [await staff('executive'), await staff('executive')];
      const others = [
        await staff('executive', 2),
        await staff('general_manager'),
        await staff('executive', ENTITY, 'suspended'),
      ];
      const f = await waiting();
      // Nobody can finish it yet, so it is not late.
      expect(await listed(f.id)).toMatchObject({
        waits: 'order',
        overdue: false,
        dueOn: '2026-02-04',
      });
      expect(await told(f.id)).toEqual([]);
      expect(await listed(f.id)).toMatchObject({ waits: 'order' });

      await setOrder(f.orders[0], how);
      const people = await told(f.id);
      expect(people).toEqual(expect.arrayContaining(holders));
      for (const id of others) expect(people).not.toContain(id);
      expect(new Set(people).size).toBe(people.length);
      expect(await listed(f.id)).toMatchObject({
        waits: 'ready',
        overdue: false,
        dueOn: counted(),
      });
      expect(await told(f.id)).toEqual([]);

      expect((await eraseNow(f.id)).erasure.waiting).toEqual([]);
      expect(await listed(f.id)).toMatchObject({ waits: null, dueOn: counted() });
      expect(await told(f.id)).toEqual([]);
    },
  );

  it('tells again when what was left waited for a second order, and that has closed too', async () => {
    const holder = await staff('executive');
    const f = await waiting(2);
    await setOrder(f.orders[0], 'cancelled');
    expect(await told(f.id)).toContain(holder);
    await eraseNow(f.id);
    expect(await listed(f.id)).toMatchObject({ waits: 'order', overdue: false });
    expect(await told(f.id)).toEqual([]);
    // A second look begins in another second than the first, as in life.
    await new Promise((r) => setTimeout(r, 1_100));
    await setOrder(f.orders[1] ?? '', 'cancelled');
    expect(await told(f.id)).toContain(holder);
    expect(await listed(f.id)).toMatchObject({ waits: 'ready' });
  });

  it('waits again when the order is taken back from its dispatch', async () => {
    const holder = await staff('executive');
    const f = await waiting();
    await setOrder(f.orders[0], 'dispatched');
    expect(await told(f.id)).toContain(holder);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update sales_orders set state = 'confirmed' where id = ${f.orders[0]}`;
      }),
    );
    expect(await told(f.id)).toEqual([]);
    expect(await listed(f.id)).toMatchObject({ waits: 'order', overdue: false });
    expect(await reasonOf(eraseNow(f.id))).toBe('privacy_orders_under_way');
  });

  it('writes the new day in the trail, and leaves the day of every other case alone', async () => {
    const f = await waiting();
    await setOrder(f.orders[0], 'cancelled');
    await told(f.id);
    const rows = await asMigrator(
      (m) => m<{ after: unknown }[]>`
        select after_json as after from audit_logs
         where command = 'notifications.due.scan' and aggregate_id = ${f.id}`,
    );
    expect(rows).toEqual([{ after: { dueOn: counted() } }]);
    const other = await inHand('access', contact((await customer()).person));
    expect(
      await reasonOf(
        asMigrator((m) => m`update privacy_requests set due_on = '2099-01-01' where id = ${other}`),
      ),
    ).toMatch(/its due day is counted anew only when an order closed/);
  });
});
