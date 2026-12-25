import { AGENT_PRINCIPAL_IDS, ASSISTANT_WORD_KEYS, newId } from '@shakti/contracts';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asMigrator, closeDb, seedCustomerPair, type PrivacyCustomer } from '../../src/testing';

afterAll(closeDb);

/**
 * What the assistants wrote and what was said on WhatsApp go with the person
 * (docs/runs/phase7/fu-erase-assistants.md): `app.erase_assistant_words()` takes them, and the
 * append-only guards let exactly that through, for the rows it named in its own transaction.
 * Every case is taken back.
 */

type Tx = postgres.TransactionSql;

let mine: PrivacyCustomer;
let other: PrivacyCustomer;
let owner = '';
beforeAll(async () => {
  const pair = await seedCustomerPair();
  [mine, other, owner] = [pair.kept, pair.merged, pair.owner];
});

/** Runs the work and takes it back, whatever it did. */
async function tried<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  const undone = new Error('taken back');
  let answer: { value: T } | undefined;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      answer = { value: await work(tx) };
      throw undone;
    }),
  ).catch((e: unknown) => {
    if (e !== undone) throw e;
  });
  if (answer === undefined) throw new Error('the work gave no answer');
  return answer.value;
}

/** What the statement is refused with, or `allowed`; the transaction goes on. */
async function outcome(tx: Tx, work: (sp: Tx) => Promise<unknown>): Promise<string> {
  try {
    await tx.savepoint((sp) => work(sp));
    return 'allowed';
  } catch (e) {
    return (e as Error).message;
  }
}

const scope = (tx: Tx, ...ids: string[]) =>
  tx`insert into app.lead_anonymise_scope (tx, subject_id)
     select pg_current_xact_id(), s from unnest(${ids}::uuid[]) s`;

const actionsOf = (tx: Tx, c: PrivacyCustomer) =>
  tx<{ id: string; input_json: Record<string, unknown>; decided_input_json: unknown }[]>`
    select id, input_json, decided_input_json from agent_actions
     where id = any (${c.rows.agent_actions ?? []}::uuid[]) order by decided_at nulls first, id`;

/** What `app.provider_id_digest()` makes of an id, by the domain's own rule. */
const digest = (id: unknown) =>
  typeof id === 'string' ? `sha256:${createHash('sha256').update(id).digest('hex')}` : null;

const messagesOf = (tx: Tx, c: PrivacyCustomer) =>
  tx<Record<string, unknown>[]>`
    select * from whatsapp_messages where thread_id = ${c.threadId} order by direction, kind, id`;

describe('the keys that hold words', () => {
  it('are the ones the contract names', async () => {
    const [row] = await asMigrator(
      (m) => m<{ keys: string[] }[]>`select app.assistant_word_keys() as keys`,
    );
    expect(row?.keys).toEqual([...ASSISTANT_WORD_KEYS]);
  });
});

describe('app.erase_assistant_words()', () => {
  it('may be run by no request role, nor may what it stands on', async () => {
    const found = await asMigrator(
      (m) => m<{ role: string; fn: string }[]>`
        select r.rolname as role, p.proname as fn
          from pg_roles r, pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'app'
           and p.proname in ('erase_assistant_words', 'assistant_word_keys', 'records_gone',
                             'agent_actions_refuse_gone', 'agent_run_traces_skip_gone',
                             'privacy_unmatched_chats', 'copilot_notes_refuse_gone',
                             'provider_id_digest')
           and r.rolname in ('app_user', 'app_reader', 'readonly_reporter', 'auth_service',
                             'outbox_publisher', 'webhook_receiver')
           and has_function_privilege(r.oid, p.oid, 'execute')`,
    );
    expect(found).toEqual([]);
  });

  it('is called by the ways a person’s records go that its row in the documents names, and by no other', async () => {
    const callers = await asMigrator(
      (m) => m<{ fn: string }[]>`
        select 'app.' || p.proname || '()' as fn
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'app' and p.proname <> 'erase_assistant_words'
           and p.prosrc ~ 'app\\.erase_assistant_words\\('
         order by p.proname`,
    );
    const document = readFileSync(
      new URL('../../../../docs/05-database.md', import.meta.url),
      'utf8',
    );
    const row = document.split('\n').find((l) => l.startsWith('| `app.erase_assistant_words('));
    const named = /called by (.*?) alone/.exec(row ?? '')?.[1] ?? '';
    expect([...named.matchAll(/`(app\.\w+\(\))`/g)].map((m) => m[1]).sort()).toEqual(
      callers.map((c) => c.fn),
    );
    expect(callers).toHaveLength(3);
  });

  it('empties what it was given, keeps the rest of each row, and counts', async () => {
    await tried(async (tx) => {
      const before = { actions: await actionsOf(tx, mine), messages: await messagesOf(tx, mine) };
      const others = [await actionsOf(tx, other), await messagesOf(tx, other)];
      const [row] = await tx<{ answer: unknown }[]>`
        select app.erase_assistant_words(array[${mine.leadId}]::uuid[], array[${mine.threadId}]::uuid[], '{}') as answer`;
      expect(row?.answer).toEqual({ assistant_drafts: 2, messages: 4 });
      const after = { actions: await actionsOf(tx, mine), messages: await messagesOf(tx, mine) };
      expect(after.actions).toEqual(
        before.actions.map((a) => ({
          ...a,
          input_json: { opportunityId: mine.leadId },
          decided_input_json: a.decided_input_json === null ? null : { opportunityId: mine.leadId },
        })),
      );
      expect(after.messages).toEqual(
        before.messages.map((m) => ({
          ...m,
          body_masked: null,
          button_payload: null,
          template_params: null,
          provider_message_id: digest(m.provider_message_id),
          media_summary:
            m.media_summary === null ? null : { contentType: 'video/mp4', verdict: 'not_kept' },
        })),
      );
      expect([await actionsOf(tx, other), await messagesOf(tx, other)]).toEqual(others);
      // Once more finds nothing left.
      const [again] = await tx<{ answer: unknown }[]>`
        select app.erase_assistant_words(array[${mine.leadId}]::uuid[], array[${mine.threadId}]::uuid[], '{}') as answer`;
      expect(again?.answer).toEqual({ assistant_drafts: 0, messages: 0 });
    });
  });

  it('given nothing, or a customer’s id, touches nothing', async () => {
    await tried(async (tx) => {
      const before = [await actionsOf(tx, mine), await messagesOf(tx, mine)];
      for (const [leads, threads] of [
        [[], []],
        [null, null],
        [[mine.accountId], [mine.accountId]],
      ] as const) {
        const [row] = await tx<{ answer: unknown }[]>`
          select app.erase_assistant_words(${leads}::uuid[], ${threads}::uuid[], ${leads}::uuid[]) as answer`;
        expect(row?.answer).toEqual({ assistant_drafts: 0, messages: 0 });
      }
      expect([await actionsOf(tx, mine), await messagesOf(tx, mine)]).toEqual(before);
    });
  });
});

describe('the guard of a suggestion', () => {
  const strip = (tx: Tx, id: string) =>
    tx`update agent_actions set input_json = input_json - ${ASSISTANT_WORD_KEYS as string[]}::text[],
              decided_input_json = decided_input_json - ${ASSISTANT_WORD_KEYS as string[]}::text[]
        where id = ${id}`;

  it('lets the words go only for a suggestion named by its own id, in this transaction', async () => {
    await tried(async (tx) => {
      for (const { id } of await actionsOf(tx, mine)) {
        expect(await outcome(tx, (sp) => strip(sp, id))).toMatch(/changes only its decision/);
        // Its lead, its customer and its chat are named, and it is not.
        const wide = await outcome(tx, async (sp) => {
          await scope(sp, mine.leadId, mine.accountId, mine.threadId);
          await strip(sp, id);
        });
        expect(wide).toMatch(/changes only its decision/);
        const named = await outcome(tx, async (sp) => {
          await scope(sp, id);
          await strip(sp, id);
        });
        expect(named).toBe('allowed');
      }
    });
    // Named in a transaction that is over, it opens nothing.
    const [first] = await tried((tx) => actionsOf(tx, other));
    await tried((tx) => scope(tx, first?.id ?? ''));
    expect(await tried((tx) => outcome(tx, (sp) => strip(sp, first?.id ?? '')))).toMatch(
      /changes only its decision/,
    );
  });

  it('lets nothing else change with them, and no key stay behind', async () => {
    await tried(async (tx) => {
      const [, decided] = await actionsOf(tx, mine);
      const id = decided?.id ?? '';
      await scope(tx, id);
      const keys = ASSISTANT_WORD_KEYS as string[];
      const attempts: ((sp: Tx) => Promise<unknown>)[] = [
        ...keys.map(
          (k) => (sp: Tx) =>
            sp`update agent_actions set input_json = input_json - ${k}::text where id = ${id}`,
        ),
        // The changed copy stays.
        (sp) =>
          sp`update agent_actions set input_json = input_json - ${keys}::text[] where id = ${id}`,
        (sp) => sp`update agent_actions set input_json = '{}'::jsonb,
                          decided_input_json = decided_input_json - ${keys}::text[] where id = ${id}`,
        (
          sp,
        ) => sp`update agent_actions set input_json = (input_json - ${keys}::text[]) || '{"more": 1}',
                          decided_input_json = decided_input_json - ${keys}::text[] where id = ${id}`,
        (sp) => sp`update agent_actions set input_json = input_json - ${keys}::text[],
                          decided_input_json = decided_input_json - ${keys}::text[], edited = false
                    where id = ${id}`,
        (sp) => sp`update agent_actions set input_json = input_json - ${keys}::text[],
                          decided_input_json = decided_input_json - ${keys}::text[], decided_by = null,
                          decided_at = null, state = 'proposed' where id = ${id}`,
        (sp) => sp`delete from agent_actions where id = ${id}`,
      ];
      for (const attempt of attempts) expect(await outcome(tx, attempt)).not.toBe('allowed');
    });
  });
});

describe('the guards of a message', () => {
  const empty = (tx: Tx, c: PrivacyCustomer) =>
    tx`update whatsapp_messages set body_masked = null, button_payload = null, template_params = null,
              media_summary = media_summary - 'name',
              provider_message_id = app.provider_id_digest(provider_message_id) where thread_id = ${c.threadId}`;

  it('let the words go, theirs and ours, only for a chat named in this transaction', async () => {
    await tried(async (tx) => {
      expect(await outcome(tx, (sp) => empty(sp, mine))).not.toBe('allowed');
      const wide = await outcome(tx, async (sp) => {
        await scope(sp, mine.accountId, mine.leadId, other.threadId);
        await empty(sp, mine);
      });
      expect(wide).not.toBe('allowed');
      await scope(tx, mine.threadId);
      expect(await outcome(tx, (sp) => empty(sp, mine))).toBe('allowed');
    });
  });

  it('let nothing else change with them', async () => {
    await tried(async (tx) => {
      await scope(tx, mine.threadId);
      const c = mine.threadId;
      const attempts: ((sp: Tx) => Promise<unknown>)[] = [
        (sp) =>
          sp`update whatsapp_messages set body_masked = 'Something else' where thread_id = ${c}`,
        (
          sp,
        ) => sp`update whatsapp_messages set body_masked = null, button_payload = null, template_params = null,
                          template_name = 'another' where thread_id = ${c} and kind = 'template'`,
        (
          sp,
        ) => sp`update whatsapp_messages set body_masked = null, button_payload = null, template_params = null,
                          created_at = created_at - interval '1 second' where thread_id = ${c}`,
        (
          sp,
        ) => sp`update whatsapp_messages set body_masked = null, button_payload = null, template_params = null,
                          sent_by = ${AGENT_PRINCIPAL_IDS['agent:concierge']}
                    where thread_id = ${c} and direction = 'outbound'`,
        (
          sp,
        ) => sp`update whatsapp_messages set body_masked = null, button_payload = null, template_params = null,
                          provider_message_id = 'wamid.other' where thread_id = ${c} and direction = 'inbound'`,
        // The words with the id left as it was, and an id with another in its place.
        (
          sp,
        ) => sp`update whatsapp_messages set body_masked = null, button_payload = null, template_params = null
                    where thread_id = ${c} and provider_message_id is not null`,
        (sp) => sp`update whatsapp_messages
                      set provider_message_id = app.provider_id_digest(provider_message_id || 'x')
                    where thread_id = ${c}`,
        (sp) => sp`update whatsapp_messages set media_summary = null
                    where thread_id = ${c} and media_summary is not null`,
        (sp) => sp`update whatsapp_messages set media_summary = media_summary - 'contentType'
                    where thread_id = ${c} and media_summary is not null`,
        (sp) => sp`update whatsapp_messages set media_summary = media_summary || '{"name": "x"}'
                    where thread_id = ${c} and media_summary is not null`,
        (sp) => sp`delete from whatsapp_messages where thread_id = ${c}`,
      ];
      const answers: string[] = [];
      for (const attempt of attempts) answers.push(await outcome(tx, attempt));
      expect(answers.filter((a) => a === 'allowed')).toEqual([]);
    });
  });
});

describe('after the records are gone', () => {
  const file = (tx: Tx, input: Record<string, string>) =>
    tx`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state, created_by)
       select ${newId()}, entity_id, run_id, agent, action_type, ${tx.json(input)}, 'suggest', 'proposed', created_by
         from agent_actions where id = ${mine.rows.agent_actions?.[0] ?? ''}`;

  /** A run with its trace, and how many traces were kept of it. */
  const trace = async (
    tx: Tx,
    type: string | null,
    subject: string | null,
    thread: string | null,
  ) => {
    const run = newId();
    await tx`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, request_id)
      values (${run}, 1, 'agent:concierge', ${AGENT_PRINCIPAL_IDS['agent:concierge']}, 'fixture',
              'messaging.reply.send', 'failed', 'fixture')`;
    const rows =
      await tx`insert into agent_run_traces (id, entity_id, run_id, agent, subject_type, subject_id,
                                                        thread_id, calls_json)
      values (${newId()}, 1, ${run}, 'agent:concierge', ${type}, ${subject}, ${thread},
              ${tx.json([{ prompt: 'words' }])}) returning id`;
    return rows.length;
  };

  it('a suggestion about the lead or the chat is refused, and any other is filed', async () => {
    await tried(async (tx) => {
      expect(await outcome(tx, (sp) => file(sp, { opportunityId: mine.leadId }))).toBe('allowed');
      expect(await outcome(tx, (sp) => file(sp, { threadId: mine.threadId }))).toBe('allowed');
      await tx`update opportunities set anonymised_at = now() where id = ${mine.leadId}`;
      expect(await outcome(tx, (sp) => file(sp, { opportunityId: mine.leadId }))).toMatch(
        /records this is about were removed/,
      );
      await tx`update whatsapp_threads set wa_id = null where id = ${mine.threadId}`;
      expect(await outcome(tx, (sp) => file(sp, { threadId: mine.threadId }))).toMatch(
        /records this is about were removed/,
      );
      // Another customer's, one about nobody, and an id that is not one.
      expect(await outcome(tx, (sp) => file(sp, { opportunityId: other.leadId }))).toBe('allowed');
      expect(await outcome(tx, (sp) => file(sp, { projectId: newId() }))).toBe('allowed');
      expect(await outcome(tx, (sp) => file(sp, { opportunityId: 'none' }))).toBe('allowed');
    });
  });

  it('a run is kept without the trace of what it read', async () => {
    await tried(async (tx) => {
      expect(await trace(tx, 'opportunity', mine.leadId, null)).toBe(1);
      expect(await trace(tx, 'account', mine.accountId, null)).toBe(1);
      expect(await trace(tx, null, null, mine.threadId)).toBe(1);
      await tx`update opportunities set anonymised_at = now() where id = ${mine.leadId}`;
      expect(await trace(tx, 'opportunity', mine.leadId, null)).toBe(0);
      await tx`update whatsapp_threads set wa_id = null where id = ${mine.threadId}`;
      expect(await trace(tx, null, null, mine.threadId)).toBe(0);
      expect(await trace(tx, 'opportunity', other.leadId, mine.threadId)).toBe(0);
      expect(await trace(tx, 'opportunity', other.leadId, other.threadId)).toBe(1);
    });
  });

  it('a trace goes when its chat is named, with no customer named', async () => {
    await tried(async (tx) => {
      await trace(tx, 'opportunity', other.leadId, mine.threadId);
      await trace(tx, 'opportunity', other.leadId, other.threadId);
      await scope(tx, mine.threadId);
      const left = await tx<{ thread_id: string }[]>`
        select thread_id from agent_run_traces where thread_id in (${mine.threadId}, ${other.threadId})`;
      expect(left.map((r) => r.thread_id)).toEqual([other.threadId]);
    });
  });

  it('a message still waiting is not taken to be sent, not even the answer to a STOP', async () => {
    const sentFor = (c: PrivacyCustomer) =>
      tried(async (tx) => {
        const ids = [newId(), newId()];
        const day = new Date();
        await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, template_name,
                                                template_params, status, sent_by, created_at)
          values (${ids[0] ?? ''}, 1, ${c.threadId}, 'outbound', 'template', 'fixture', '["A"]', 'queued', ${owner}, ${day}),
                 (${ids[1] ?? ''}, 1, ${c.threadId}, 'outbound', 'system', 'fixture', '[]', 'queued', ${owner}, ${day})`;
        if (c === mine) await tx`update whatsapp_threads set wa_id = null where id = ${c.threadId}`;
        await tx`select set_config('app.user_id', ${owner}, true), set_config('app.entity_ids', '{1}', true),
                        set_config('app.permissions', 'messaging.process:entity', true)`;
        const answers: boolean[] = [];
        for (const id of ids) {
          const [row] = await tx<
            { taken: boolean }[]
          >`select app.whatsapp_claim_send(${id}::uuid) as taken`;
          answers.push(row?.taken ?? false);
        }
        return answers;
      });
    expect(await sentFor(other)).toEqual([true, true]);
    expect(
      await sentFor(mine),
      'app.whatsapp_claim_send() takes no message of a chat with no number, of any kind',
    ).toEqual([false, false]);
  });
});
