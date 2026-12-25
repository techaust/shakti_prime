import {
  newId,
  type Principal,
  PRIVACY_COVERAGE,
  PRIVACY_TAKEN,
  type PrivacyCopyChatAsRead,
  type PrivacyCopyChatDto,
  type PrivacyCopyChoice,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  type PrivacySubjectsFixture,
  seedPrivacySubjects,
  testTag,
  tierId,
  whatsappChannel,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { privacyExportRecords, recordPrivacyExport } from '../../src/commands/privacy/export';
import {
  answerPrivacyRequest,
  choosePrivacyCopyChat,
  exportPrivacyRequest,
} from '../../src/commands/privacy/requests';
import { listPrivacyLeftOut } from '../../src/queries/privacy/items';
import { toldOf } from '../as-read-press';
import {
  choose,
  customer,
  type Customer,
  erasureExecutive,
  inHand,
  itemsOf,
  reasonOf,
  run,
} from './erasure-support';

/**
 * The person's copy and their erasure go by the same records (docs/runs/phase7/fu-erase-assistants.md):
 * a chat with no customer is in the copy when an erasure would take it, one that somebody else may
 * have written in only once whoever handles the case says that it is theirs, and whatever an
 * erasure takes is in the copy or in the list of what is not, with why (`PRIVACY_TAKEN`).
 */

afterAll(closeDb);
vi.setConfig({ testTimeout: 60_000 });

let exec: Principal;
let workers: Principal;
let fx: PrivacySubjectsFixture;
const channels: Record<number, string> = {};
const priceList = newId();

beforeAll(async () => {
  exec = await erasureExecutive();
  workers = await createTestPrincipal('system:workers', [1]);
  fx = await seedPrivacySubjects();
  for (const entity of [1, 2]) channels[entity] = (await whatsappChannel(entity)).channelId;
  await asMigrator(
    (m) => m`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
      values (${priceList}, ${tierId('dealer')}, 1, ${1_000_000 + (Date.now() % 800_000)}, '2090-01-01', now())`,
  );
});

type Copy = NonNullable<Awaited<ReturnType<typeof privacyExportRecords>>>;

/** The copy of a case, made as the worker makes it. */
async function copyFor(requestId: string): Promise<Copy> {
  const { fileId } = await run<{ fileId: string }>(exec, exportPrivacyRequest, {
    entityId: 1,
    requestId,
  });
  const copy = await asPrincipal(workers, ({ tx }) =>
    privacyExportRecords({ tx }, 1, requestId, fileId),
  );
  if (copy === undefined) throw new Error('no copy');
  return copy;
}

const about = (person: string) => ({ kind: 'contact', id: person });

/** What the case tells its handler is left out. */
const askedOf = (requestId: string, who = exec): Promise<PrivacyCopyChatDto[]> =>
  asPrincipal(
    who,
    async (ctx) => (await listPrivacyLeftOut(ctx, { entityId: 1, requestId })).chats,
  );

/** How far the case's page showed a chat; any time for one that it does not show. */
const pageOf = async (requestId: string, threadId: string): Promise<PrivacyCopyChatAsRead> => {
  const chat = (await askedOf(requestId)).find((c) => c.recordId === threadId);
  return { at: chat?.at ?? new Date().toISOString() };
};

const say = async (
  requestId: string,
  threadId: string,
  choice: PrivacyCopyChoice,
  who = exec,
  seen?: PrivacyCopyChatAsRead,
) =>
  run(who, choosePrivacyCopyChat, {
    entityId: 1,
    requestId,
    threadId,
    choice,
    seen: seen ?? (await pageOf(requestId, threadId)),
  });

interface Chat {
  thread: string;
  /** Every word in it, theirs and ours. */
  words: string[];
}

/** A chat on a number, matched to no customer: a message, a photo, what we sent, and a paper. */
async function unmatched(phone: string, entity = 1): Promise<Chat> {
  const [thread, file, tag] = [newId(), newId(), testTag(10)];
  const words = [`Hello ${tag}`, `Our answer ${tag}`, `Filled ${tag}`];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
        values (${file}, ${entity}, 'whatsapp_media', 'local', ${`${String(entity)}/whatsapp_media/${file}`},
                ${`Photo ${tag}.jpg`}, 'image/jpeg', 10, ${'d'.repeat(64)}, 'ready', ${exec.id})`;
      await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, last_inbound_at, created_by)
        values (${thread}, ${entity}, ${channels[entity] ?? ''}, ${phone.slice(1)}, now(), ${exec.id})`;
      await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, provider_message_id,
                                              body_masked, button_payload, file_id)
        values (${newId()}, ${entity}, ${thread}, 'inbound', 'media', ${`wamid.${newId()}`}, ${words[0] ?? ''},
                ${`press ${tag}`}, ${file})`;
      await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, body_masked, template_name,
                                              template_params, status, sent_by)
        values (${newId()}, ${entity}, ${thread}, 'outbound', 'text', ${words[1] ?? ''}, null, null, 'sent', ${exec.id}),
               (${newId()}, ${entity}, ${thread}, 'outbound', 'template', null, 'quote_ready',
                ${tx.json([words[2] ?? ''])}, 'sent', ${exec.id})`;
    }),
  );
  return { thread, words };
}

/** The number typed for a second person, on a customer of their own. */
const sharing = (c: Customer) => customer({ phone: c.phone });

describe('a chat with no customer, in the person’s copy', () => {
  it('is in it on a number that is theirs alone, with its photo; another company’s is not', async () => {
    const c = await customer();
    const [chat, elsewhere] = [await unmatched(c.phone), await unmatched(c.phone, 2)];
    const requestId = await inHand('access', about(c.person));
    expect(await askedOf(requestId)).toEqual([]);
    const copy = await copyFor(requestId);
    const messages = JSON.stringify(copy.messages);
    for (const w of chat.words) expect(messages).toContain(w);
    expect(copy.media).toHaveLength(1);
    expect(copy.leftOut).toBe(false);
    expect(JSON.stringify(copy)).not.toContain(elsewhere.words[0]);
    // By lead, the customer’s one person is asked about, and their copy holds the same chat.
    const byLead = await copyFor(await inHand('access', { kind: 'lead', id: c.lead }));
    expect(JSON.stringify(byLead.messages)).toContain(chat.words[0]);
  });

  it('on a number somebody else has too, is named to the case and out of the copy until said to be theirs', async () => {
    const c = await customer();
    const other = await sharing(c);
    const chat = await unmatched(c.phone);
    const requestId = await inHand('access', about(c.person));
    expect(await askedOf(requestId)).toMatchObject([
      { kind: 'chat', recordId: chat.thread, text: chat.words[0], closed: null, choice: null },
    ]);
    const holds = async (id: string) => {
      const copy = await copyFor(id);
      return [JSON.stringify(copy).includes(chat.words[0] ?? ''), copy.media?.length, copy.leftOut];
    };
    expect(await holds(requestId)).toEqual([false, 0, true]);
    await say(requestId, chat.thread, 'theirs');
    expect(await askedOf(requestId)).toMatchObject([{ choice: 'theirs' }]);
    expect(await holds(requestId)).toEqual([true, 1, false]);
    // Said of one person’s case, it is not said of the other’s.
    const others = await inHand('access', about(other.person));
    expect(await askedOf(others)).toMatchObject([{ recordId: chat.thread, choice: null }]);
    expect(await holds(others)).toEqual([false, 0, true]);
    await say(requestId, chat.thread, 'not_theirs');
    expect(await holds(requestId)).toEqual([false, 0, false]);
    // What somebody wrote since may be anyone’s again.
    await say(requestId, chat.thread, 'theirs');
    await asMigrator(
      (m) =>
        m`update whatsapp_threads set last_inbound_at = now() + interval '1 minute' where id = ${chat.thread}`,
    );
    expect(await askedOf(requestId)).toMatchObject([{ choice: null }]);
    expect(await holds(requestId)).toEqual([false, 0, true]);
  });

  it('is not said to be theirs by a page that a message reached since', async () => {
    const c = await customer();
    await sharing(c);
    const chat = await unmatched(c.phone);
    const requestId = await inHand('access', about(c.person));
    const page = await pageOf(requestId, chat.thread);
    await asMigrator(
      (m) =>
        m`update whatsapp_threads set last_inbound_at = now() + interval '1 minute' where id = ${chat.thread}`,
    );
    const now = await pageOf(requestId, chat.thread);
    const told = await toldOf(say(requestId, chat.thread, 'theirs', exec, page));
    expect(told).toMatchObject({ changed: ['at'], now });
    // Nothing is said of it, so nothing of it is told, until it is read as it stands.
    expect(await askedOf(requestId)).toMatchObject([{ choice: null }]);
    await say(requestId, chat.thread, 'theirs', exec, now);
    expect(await askedOf(requestId)).toMatchObject([{ choice: 'theirs' }]);
  });

  it('is said to be theirs only by who handles the case, while it is in hand, and only when asked about', async () => {
    const c = await customer();
    await sharing(c);
    const [chat, elsewhere] = [await unmatched(c.phone), await unmatched(c.phone, 2)];
    const requestId = await inHand('access', about(c.person));
    for (const role of ['general_manager', 'tele_caller_cc', 'system:workers'] as const) {
      const who = await createTestPrincipal(role, [1]);
      await expect(say(requestId, chat.thread, 'theirs', who), role).rejects.toMatchObject({
        code: 'forbidden',
      });
      await expect(askedOf(requestId, who), role).rejects.toMatchObject({ code: 'forbidden' });
    }
    // An Executive of another company.
    const away = await createTestPrincipal('executive', [2]);
    await expect(say(requestId, chat.thread, 'theirs', away)).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(askedOf(requestId, away)).rejects.toMatchObject({ code: 'forbidden' });
    for (const not of [elsewhere.thread, newId()]) {
      expect(await reasonOf(say(requestId, not, 'theirs'))).toBe('privacy_item_missing');
    }
    expect(await askedOf(requestId)).toMatchObject([{ choice: null }]);
    // An erasure asks its own question, and its case has no copy.
    const erasure = await inHand('erasure', about(c.person));
    expect(await askedOf(erasure)).toEqual([]);
    expect(await reasonOf(say(erasure, chat.thread, 'theirs'))).toBe('privacy_export_not_access');
    expect((await itemsOf(erasure)).map((i) => [i.recordId, i.choice]).sort()).toEqual(
      [chat.thread, elsewhere.thread].sort().map((id) => [id, null]),
    );
    // Its trail says that a choice was made and what it was, never whose chat or its words.
    await say(requestId, chat.thread, 'theirs');
    const [row] = await asMigrator(
      (m) => m<{ input: unknown; before: unknown; after: unknown }[]>`
        select input_json as input, before_json as before, after_json as after from audit_logs
         where aggregate_id = ${requestId} and command = 'privacy.request.copy_chat.choose' and outcome = 'ok'`,
    );
    expect(row).toMatchObject({ after: { itemKind: 'chat', itemChoice: 'theirs' } });
    expect(JSON.stringify(row)).not.toContain(chat.words[0]);
    await answerCase(requestId);
    expect(await askedOf(requestId)).toMatchObject([{ choice: 'theirs' }]);
    expect(await reasonOf(say(requestId, chat.thread, 'not_theirs'))).toBe(
      'privacy_request_not_in_progress',
    );
  });
});

/** The case answered, with a copy recorded as the worker records it. */
async function answerCase(requestId: string): Promise<void> {
  const { fileId } = await run<{ fileId: string }>(exec, exportPrivacyRequest, {
    entityId: 1,
    requestId,
  });
  await run(workers, recordPrivacyExport, {
    entityId: 1,
    requestId,
    fileId,
    bucket: 'local',
    key: `1/privacy_export/${fileId}.zip`,
    name: 'Records.zip',
    size: 120,
    sha256: 'c'.repeat(64),
    counts: { people: 1 },
  });
  await run(exec, answerPrivacyRequest, { entityId: 1, requestId, answer: 'Sent by email.' });
}

interface Taken {
  table: string;
  column: string;
  value: string;
}

/**
 * What `app.erase_privacy_subject()` takes out of every table of ours, value by value, in a
 * transaction taken back. Of company 1 and of what the companies share: another company's records
 * are in that company's own copy.
 */
async function takenBy(requestId: string): Promise<Taken[]> {
  const undone = new Error('taken back');
  let taken: Taken[] = [];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const tables = await tx<{ name: string; key: string; made: string[] }[]>`
        select c.relname::text as name,
               (select string_agg(format('x.%I::text', a.attname), ' || ''|'' || ' order by a.attnum)
                  from pg_index i join pg_attribute a on a.attrelid = c.oid and a.attnum = any (i.indkey)
                 where i.indrelid = c.oid and i.indisprimary) as key,
               -- What the database makes itself of another column.
               array(select a.attname::text from pg_attribute a
                      where a.attrelid = c.oid and a.attgenerated <> '') as made
          from pg_class c
         where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relispartition`;
      const rows = tables
        .map(
          (t) => `select '${t.name}' as t, ${t.key} as k,
                         to_jsonb(x) - '{${t.made.join(',')}}'::text[] as j from public."${t.name}" x`,
        )
        .join(' union all ');
      await tx.unsafe(`create temp table was on commit drop as ${rows}`);
      await tx`select set_config('app.user_id', ${exec.id}, true), set_config('app.entity_ids', '{1,2}', true),
                      set_config('app.permissions', 'privacy.write:entity', true)`;
      await tx`select app.erase_privacy_subject(1::smallint, ${requestId}::uuid)`;
      await tx.unsafe(`create temp table is_now on commit drop as ${rows}`);
      taken = await tx<Taken[]>`
        select distinct w.t as table, c.key as column, v.value #>> '{}' as value
          from was w left join is_now n on n.t = w.t and n.k = w.k
          cross join lateral jsonb_each(w.j) c
          cross join lateral jsonb_path_query(c.value, 'strict $.**') v(value)
         where w.j is distinct from n.j and c.value is distinct from n.j -> c.key
           and jsonb_typeof(v.value) in ('string', 'number')
           and coalesce(w.j ->> 'entity_id', '1') = '1'`;
      throw undone;
    }),
  ).catch((e: unknown) => {
    if (e !== undone) throw e;
  });
  // An id, a time and the company say nothing of anybody.
  return taken.filter(
    (t) =>
      t.column !== 'entity_id' &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(t.value) &&
      !/^\d{4}-\d{2}-\d{2}T/.test(t.value),
  );
}

/** Whether the part of the copy that should hold a value does. */
function held(copy: Copy, where: string, value: string): boolean {
  const [part = '', column = ''] = where.split('.');
  const rows = (copy as unknown as Record<string, Record<string, unknown>[]>)[part] ?? [];
  return rows.some((r) => {
    const v = r[column];
    if (v === null || v === undefined) return false;
    if (typeof v === 'number' || /^-?\d+(\.\d+)?$/.test(value)) {
      if (Number(v) === Number(value)) return true;
    }
    return (typeof v === 'string' ? v : JSON.stringify(v)).includes(value);
  });
}

/** Of a customer that is theirs alone: what staff and assistants wrote, papers, a call and a quote. */
async function filled(): Promise<Customer> {
  const c = await customer();
  const mark = testTag(10);
  const files = {
    paper: newId(),
    upload: newId(),
    recording: newId(),
    transcript: newId(),
    quote: newId(),
  };
  const [paper, call, logged, quote] = [newId(), newId(), newId(), newId()];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update contacts set email = ${`${mark}@example.test`} where id = ${c.person}`;
      await tx`update customer_sites set tehsil = ${`Tehsil ${mark}`}, district = 'Jaipur', pin = '302001',
                                         lat = 26.123456, lng = 75.654321 where id = ${c.site}`;
      const purposes = {
        paper: 'customer_document',
        upload: 'customer_document',
        recording: 'call_recording',
        transcript: 'call_transcript',
        quote: 'quote_pdf',
      } as const;
      for (const [what, id] of Object.entries(files)) {
        const purpose = purposes[what as keyof typeof purposes];
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status,
                                    account_id, created_by)
          values (${id}, 1, ${purpose}, 'local', ${`1/${purpose}/${id}`}, ${`${what} ${mark}.pdf`},
                  'application/pdf', 10, ${'e'.repeat(64)}, 'ready', ${what === 'upload' || what === 'paper' ? c.account : null}, ${exec.id})`;
      }
      await tx`insert into documents (id, entity_id, account_id, kind, file_id, sensitive, filed_by_kind, filed_by)
        values (${paper}, 1, ${c.account}, 'identity_proof', ${files.paper}, true, 'person', ${exec.id})`;
      await tx`insert into identity_documents (id, entity_id, account_id, document_id, kind, last4, masked_file_id, created_by)
        values (${newId()}, 1, ${c.account}, ${paper}, 'aadhaar', '7531', ${files.paper}, ${exec.id})`;
      await tx`insert into activities (id, entity_id, account_id, opportunity_id, type, actor_principal_id, body)
        values (${newId()}, 1, ${c.account}, ${c.lead}, 'note', ${exec.id}, ${`Note ${mark}`})`;
      await tx`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, kind, title, due_at, created_by)
        values (${newId()}, 1, ${c.lead}, ${c.account}, ${exec.id}, 'follow_up', ${`Task ${mark}`}, now(), ${exec.id})`;
      await tx`insert into calls (id, entity_id, opportunity_id, caller_id, direction, number_series,
                                  disposition_id, attempt_no, started_at, duration_s)
        select ${logged}, 1, ${c.lead}, ${exec.id}, 'outbound', '140', d.id, 1, now(), 30
          from call_dispositions d where d.entity_id is null or d.entity_id = 1 order by d.id limit 1`;
      await tx`insert into provider_calls (id, entity_id, opportunity_id, contact_phone_id, caller_id, direction, series,
                                           purpose, provider_call_sid, status, started_at, ended_at, duration_s,
                                           recording_file_id, transcript_file_id, call_id)
        select ${call}, 1, ${c.lead}, p.id, ${exec.id}, 'outbound', '140', 'promotional', ${`sid-${call}`}, 'completed',
               now(), now(), 30, ${files.recording}, ${files.transcript}, ${logged}
          from contact_phones p where p.contact_id = ${c.person}`;
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, site_id, tier_id, price_list_id,
                                   scheme, place_of_supply_state, supply_kind, valid_until, state, subtotal, cgst, sgst,
                                   igst, tax_total, round_off, grand_total, pdf_file_id, created_by)
        values (${quote}, 1, ${`CEQ/${quote}`}, '2098-99', ${c.lead}, ${c.account}, ${c.site}, ${tierId('dealer')},
                ${priceList}, 'none', '08', 'intra', now() + interval '15 days', 'sent', 1000, 90, 90, 0, 180, 0, 1180,
                ${files.quote}, ${exec.id})`;
    }),
  );
  return c;
}

describe('whatever an erasure takes', () => {
  it('is in the person’s copy, or in the list of what is not, with why', async () => {
    const leftOut = new Set(
      PRIVACY_COVERAGE.flatMap((e) =>
        e.customer !== undefined && 'leftOut' in e.customer.copy ? [e.table] : [],
      ),
    );
    const own = await filled();
    await unmatched(own.phone);
    const shares = await customer();
    await sharing(shares);
    const shared = await unmatched(shares.phone);
    const problems = new Set<string>();
    const seen = new Set<string>();
    for (const person of [fx.customer.contactId, own.person, shares.person]) {
      const access = await inHand('access', about(person));
      for (const c of await askedOf(access)) await say(access, c.recordId, 'theirs');
      const copy = await copyFor(access);
      const erasure = await inHand('erasure', about(person));
      for (const item of await itemsOf(erasure)) await choose(erasure, item, 'erase');
      const taken = await takenBy(erasure);
      expect(taken.length).toBeGreaterThan(5);
      for (const t of taken) {
        if (leftOut.has(t.table)) continue;
        const name = `${t.table}.${t.column}`;
        seen.add(name);
        const line = PRIVACY_TAKEN[name];
        if (line === undefined)
          problems.add(`${name}: taken, and no line says where the copy holds it`);
        else if ('part' in line && !held(copy, line.part, t.value)) {
          problems.add(`${name}: ${line.part} does not hold what was taken`);
        }
      }
      if (person === shares.person) {
        expect(taken.map((t) => t.value)).toContain(shared.words[0]);
      }
    }
    expect([...problems].sort()).toEqual([]);
    // And a line about something no erasure takes any more goes.
    expect(Object.keys(PRIVACY_TAKEN).filter((k) => !seen.has(k))).toEqual([]);
  });
});
