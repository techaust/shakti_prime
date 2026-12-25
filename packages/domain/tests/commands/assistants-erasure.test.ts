import {
  AGENT_PRINCIPAL_IDS,
  ASSISTANT_WORD_KEYS,
  newId,
  type AgentRoleKey,
  type Principal,
} from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestUser,
  PIPELINE_SEED,
  stageId,
  testPhone,
  testTag,
  whatsappChannel,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { promotionDecisions, promotionRuns, promotionWindow } from '../../src/ai/promotion';
import { createAiProvider } from '../../src/ai/provider';
import { agentPrincipal, runAgentStep } from '../../src/ai/runtime';
import { fakeModelTransport, fakeReply } from '../../src/ai/transport';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { approveInboxItem } from '../../src/commands/agents/inbox';
import { recordAgentRun } from '../../src/commands/agents/record-run';
import { anonymiseStaleLeads } from '../../src/commands/crm/anonymise-stale-leads';
import { deleteVoiceNote } from '../../src/commands/messaging/voice-notes';
import { privacyExportRecords } from '../../src/commands/privacy/export';
import { exportPrivacyRequest } from '../../src/commands/privacy/requests';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { providerIdDigest } from '../../src/privacy/provider-id';
import { loadConciergeDraft } from '../../src/queries/agents/concierge';
import { listInbox } from '../../src/queries/agents/inbox';
import { countStaleLeads } from '../../src/queries/crm/stale-leads';
import { memoryKeyValue } from '../../src/ports/key-value';
import { memoryLogger } from '../../src/ports/logger';
import {
  customer,
  erase,
  erasureExecutive,
  inHand,
  placesOf,
  reasonOf,
  rowsOf,
  run,
  valuesOf,
  type Customer,
} from './erasure-support';
import { WORKSHOP_DEFAULTS } from '../../src/workshop-defaults';
import { age, answerOf, clean, MONTHS, workers, type CleanUp, type Tx } from './retention-support';

/**
 * What the assistants wrote about a person and what we sent them on WhatsApp goes with them, by one
 * function for both ways: the erasure somebody asked for, and the clean-up of customers gone quiet
 * (`app.erase_assistant_words()`). The words go; that a suggestion was made and what became of it,
 * that a message was sent, when and by which template, stay.
 */

afterAll(closeDb);
vi.setConfig({ testTimeout: 60_000 });

let exec: Principal;
let channel: string;
/** Somebody on the team, whose inbox a reply is filed in. */
let caller: string;

beforeAll(async () => {
  exec = await erasureExecutive();
  channel = (await whatsappChannel(1)).channelId;
  caller = (await createTestUser([{ entityId: 1, roleKey: 'tele_caller_cc' }])).id;
});

const REPLY = 'messaging.reply.send';
const QUALIFY = 'crm.lead.qualification.set';
const TASK = 'crm.task.create';

/** The two ways a person's records go, over one customer with one person. */
const WAYS = {
  'asked for': async (c: Customer) => {
    await erase({ kind: 'contact', id: c.person }, 'erase');
  },
  'at the clean-up': async (c: Customer) => {
    await age(c.account);
    expect(await clean(c.lead)).toContain(c.lead);
  },
} as const;
const ways = Object.entries(WAYS);

/** How a suggestion stands: how it was filed, and what became of it. */
const STATES = ['shadowed', 'proposed', 'approved', 'edited', 'rejected', 'executed'] as const;
type State = (typeof STATES)[number];

interface Suggestion {
  id: string;
  run: string;
  trace: string;
  item: string | null;
}

/**
 * One suggestion of an assistant, as `agents.run.record` and `agents.inbox.edit` left it before the
 * audit trail stopped keeping the words: the run, its trace, the action, its inbox item and the
 * audit rows of all three.
 */
async function suggestion(s: {
  agent: AgentRoleKey;
  type: string;
  state: State;
  subject: { type: 'opportunity' | 'account'; id: string };
  input: Record<string, unknown>;
  decided?: Record<string, unknown>;
  thread?: string;
  prompt: string;
}): Promise<Suggestion> {
  const made: Suggestion = {
    id: newId(),
    run: newId(),
    trace: newId(),
    item: s.state === 'shadowed' || s.state === 'executed' ? null : newId(),
  };
  const by = AGENT_PRINCIPAL_IDS[s.agent];
  const decided = s.state === 'approved' || s.state === 'edited' || s.state === 'rejected';
  const state = s.state === 'edited' ? 'approved' : s.state;
  const autonomy =
    s.state === 'shadowed' ? 'shadow' : s.state === 'executed' ? 'automatic' : 'needs_approval';
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const input = tx.json(s.input);
      const changed = s.state === 'edited' ? tx.json(s.decided ?? {}) : null;
      await tx`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, request_id)
        values (${made.run}, 1, ${s.agent}, ${by}, 'assistants suite', ${s.type}, 'proposed', ${made.run})`;
      await tx`insert into agent_run_traces (id, entity_id, run_id, agent, subject_type, subject_id, thread_id, calls_json)
        values (${made.trace}, 1, ${made.run}, ${s.agent}, ${s.subject.type}, ${s.subject.id}, ${s.thread ?? null},
                ${tx.json([{ prompt: s.prompt }])})`;
      await tx`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state,
                                          decided_input_json, decided_by, decided_at, edited, result_id, created_by)
        values (${made.id}, 1, ${made.run}, ${s.agent}, ${s.type}, ${input}, ${autonomy}, ${state}, ${changed},
                ${decided ? exec.id : null}, ${decided ? new Date() : null}, ${s.state === 'edited'},
                ${s.state === 'executed' ? s.subject.id : null}, ${by})`;
      if (made.item !== null) {
        await tx`insert into inbox_items (id, entity_id, kind, assignee_id, subject_type, subject_id, state,
                                          agent_action_id, done_by, done_at, created_by)
          values (${made.item}, 1, 'agent_suggestion', ${exec.id}, ${s.subject.type}, ${s.subject.id},
                  ${decided ? 'done' : 'open'}, ${made.id}, ${decided ? exec.id : null},
                  ${decided ? new Date() : null}, ${by})`;
      }
      const rows: [string, string][] = [
        ['agent_run', made.run],
        ['agent_action', made.id],
        ...(made.item === null ? [] : [['inbox_item', made.item] as [string, string]]),
      ];
      for (const [type, id] of rows) {
        await tx`insert into audit_logs (id, entity_id, actor_principal_id, actor_kind, command, aggregate_type,
                                         aggregate_id, outcome, input_json)
          values (${newId()}, 1, ${by}, 'agent', 'agents.run.record', ${type}, ${id}, 'ok',
                  ${tx.json({ entityId: 1, agent: s.agent, proposal: { input: s.input } })})`;
      }
      if (s.state === 'edited') {
        for (const [type, id] of rows.slice(1)) {
          await tx`insert into audit_logs (id, entity_id, actor_principal_id, actor_kind, command, aggregate_type,
                                           aggregate_id, outcome, input_json)
            values (${newId()}, 1, ${exec.id}, 'user', 'agents.inbox.edit', ${type}, ${id}, 'ok',
                    ${tx.json({ entityId: 1, itemId: made.item, changes: { body: s.decided?.body ?? '' } })})`;
        }
      }
    }),
  );
  return made;
}

/** The facts an assistant found for a lead, with a consumer number found nowhere else. */
const facts = (lead: string, consumerNo: string) => ({
  entityId: 1,
  opportunityId: lead,
  facts: { pumpDepthFt: 180, monthlyBillRupees: '4321.00', discomConsumerNo: consumerNo },
});

const consumer = () => `K${testTag(12)}`;

interface Chat {
  thread: string;
  /** Every message of the chat by what it is. */
  messages: Record<string, string>;
  file: string;
}

/** A chat with a person: what they wrote and sent, and everything we sent them. */
async function chat(
  c: Pick<Customer, 'name' | 'personName' | 'phone' | 'person'>,
  o: { account?: string | null; lead?: string | null; draft?: string } = {},
): Promise<Chat> {
  const thread = newId();
  const file = newId();
  const names = [
    'theirs',
    'button',
    'photo',
    'removed',
    'typed',
    'drafted',
    'template',
    'answer',
    'queued',
  ];
  const messages = Object.fromEntries(names.map((n) => [n, newId()]));
  const id = (n: string) => messages[n] ?? '';
  const hello = `Namaste ${c.personName}`;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id, contact_phone_id,
                                             opportunity_id, last_inbound_at, created_by)
        select ${thread}, 1, ${channel}, ${c.phone.slice(1)}, ${o.account ?? null},
               case when ${o.account != null}::boolean then p.id end, ${o.lead ?? null}, now(), ${exec.id}
          from contact_phones p where p.contact_id = ${c.person}`;
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
        values (${file}, 1, 'whatsapp_media', 'memory', ${`1/whatsapp_media/${file}`}, ${`${c.personName}.jpg`},
                'image/jpeg', 10, ${'c'.repeat(64)}, 'ready', ${exec.id})`;
      // Sent, delivered and long summarised: written as they stand, past the guards of a new message.
      await tx`set local session_replication_role = replica`;
      const theirs = [
        {
          id: id('theirs'),
          kind: 'text',
          body: `This is ${c.personName}`,
          press: null,
          file: null,
        },
        { id: id('button'), kind: 'button', body: c.name, press: `yes:${c.name}`, file: null },
        { id: id('photo'), kind: 'media', body: null, press: null, file },
        { id: id('removed'), kind: 'media', body: null, press: null, file },
      ];
      for (const x of theirs) {
        await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, provider_message_id,
                                                body_masked, button_payload, file_id, media_summary)
          values (${x.id}, 1, ${thread}, 'inbound', ${x.kind}, ${`wamid.${x.id}`}, ${x.body}, ${x.press}, ${x.file},
                  ${
                    x.id === id('removed')
                      ? tx.json({
                          contentType: 'image/jpeg',
                          name: `${c.personName}.jpg`,
                          size: 10,
                          verdict: 'passed',
                        })
                      : null
                  })`;
      }
      const ours = [
        { id: id('typed'), kind: 'text', body: hello, name: null, params: null, status: 'read' },
        {
          id: id('drafted'),
          kind: 'text',
          body: `${hello}, we will call`,
          name: null,
          params: null,
          status: 'delivered',
        },
        {
          id: id('template'),
          kind: 'template',
          body: null,
          name: 'quote_ready',
          params: [c.personName, 'SQ/12', '₹1,180.00'],
          status: 'sent',
        },
        {
          id: id('answer'),
          kind: 'system',
          body: `${c.name}: your order is on its way`,
          name: 'order_status',
          params: [c.name],
          status: 'failed',
        },
        {
          id: id('queued'),
          kind: 'text',
          body: `${hello}, still waiting`,
          name: null,
          params: null,
          status: 'queued',
        },
      ];
      for (const x of ours) {
        await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, body_masked, template_name,
                                                template_params, status, sent_by, drafted_by_agent_action_id)
          values (${x.id}, 1, ${thread}, 'outbound', ${x.kind}, ${x.body}, ${x.name},
                  ${x.params === null ? null : tx.json(x.params)}, ${x.status}, ${exec.id},
                  ${x.id === id('drafted') ? (o.draft ?? null) : null})`;
      }
    }),
  );
  return { thread, messages, file };
}

interface Row {
  row: Record<string, unknown>;
}
const rowOf = async (table: string, id: string): Promise<Record<string, unknown>> =>
  ((await rowsOf(table, 'id', id)) as Row[])[0]?.row ?? {};
/** In one order, whatever became of them in between. */
const rowsBy = async (table: string, column: string, id: string) =>
  ((await rowsOf(table, column, id)) as Row[])
    .map((r) => r.row)
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));

/** A row without some of its columns, to compare what must stay. */
const without = (row: Record<string, unknown>, ...columns: string[]) =>
  Object.fromEntries(Object.entries(row).filter(([key]) => !columns.includes(key)));

/** Everything of the customer that must be found nowhere. */
const allOf = (c: Customer, ...more: string[]) => [
  ...valuesOf(c),
  c.name.replace('Farm', 'Village'),
  ...more,
];

describe.each(ways)('what the assistants wrote goes with the person, %s', (_way, go) => {
  it('the facts they found for a lead, whatever became of the suggestion', async () => {
    const c = await customer();
    const no = consumer();
    const made: Suggestion[] = [];
    for (const state of STATES) {
      made.push(
        await suggestion({
          agent: state === 'executed' ? 'agent:copilot' : 'agent:concierge',
          type: QUALIFY,
          state,
          subject: { type: 'opportunity', id: c.lead },
          input: facts(c.lead, no),
          decided: facts(c.lead, no),
          prompt: `The bill of ${c.personName} says ${no}`,
        }),
      );
    }
    const before = await Promise.all(made.map((s) => rowOf('agent_actions', s.id)));
    expect(await placesOf([no])).toEqual([
      'agent_actions.decided_input_json',
      'agent_actions.input_json',
      'agent_run_traces.calls_json',
      'audit_logs.input_json',
    ]);
    await go(c);
    expect(await placesOf(allOf(c, no))).toEqual([]);
    // The act stays: who proposed what, when, how it was decided and what it made.
    for (const [i, s] of made.entries()) {
      const after = await rowOf('agent_actions', s.id);
      expect(after.input_json).toEqual({ entityId: 1, opportunityId: c.lead });
      expect(
        without(after, 'input_json', 'decided_input_json', 'created_at', 'decided_at'),
      ).toEqual(
        without(before[i] ?? {}, 'input_json', 'decided_input_json', 'created_at', 'decided_at'),
      );
    }
  });

  it('a follow-up’s title and the note beside it', async () => {
    const c = await customer();
    const s = await suggestion({
      agent: 'agent:copilot',
      type: TASK,
      state: 'edited',
      subject: { type: 'opportunity', id: c.lead },
      input: {
        entityId: 1,
        opportunityId: c.lead,
        kind: 'callback',
        title: `Call ${c.personName}`,
      },
      decided: {
        entityId: 1,
        opportunityId: c.lead,
        kind: 'callback',
        title: `Ring ${c.name}`,
        note: c.name,
      },
      prompt: c.personName,
    });
    await go(c);
    expect(await placesOf(allOf(c))).toEqual([]);
    expect(await rowOf('agent_actions', s.id)).toMatchObject({
      input_json: { entityId: 1, opportunityId: c.lead, kind: 'callback' },
      decided_input_json: { entityId: 1, opportunityId: c.lead, kind: 'callback' },
      state: 'approved',
      edited: true,
    });
  });

  it('a reply drafted for the chat, and the words a person changed it to', async () => {
    const c = await customer();
    const talk = await chat(c, { account: c.account, lead: c.lead });
    const made: Suggestion[] = [];
    for (const state of ['shadowed', 'proposed', 'approved', 'edited', 'rejected'] as const) {
      made.push(
        await suggestion({
          agent: 'agent:concierge',
          type: REPLY,
          state,
          subject: { type: 'account', id: c.account },
          input: {
            entityId: 1,
            threadId: talk.thread,
            accountId: c.account,
            body: `Dear ${c.personName}`,
          },
          decided: {
            entityId: 1,
            threadId: talk.thread,
            accountId: c.account,
            body: `Hello ${c.personName}`,
          },
          thread: talk.thread,
          prompt: `Answer ${c.personName}`,
        }),
      );
    }
    await go(c);
    expect(await placesOf(allOf(c))).toEqual([]);
    for (const s of made) {
      expect((await rowOf('agent_actions', s.id)).input_json).toEqual({
        entityId: 1,
        threadId: talk.thread,
        accountId: c.account,
      });
    }
  });

  it('the audit rows of the run, the suggestion and its inbox item keep who, what and when', async () => {
    const c = await customer();
    const no = consumer();
    const s = await suggestion({
      agent: 'agent:concierge',
      type: QUALIFY,
      state: 'edited',
      subject: { type: 'opportunity', id: c.lead },
      input: facts(c.lead, no),
      decided: { ...facts(c.lead, no), body: `Hello ${c.personName}` },
      prompt: no,
    });
    const rows = async () => [
      ...(await rowsBy('audit_logs', 'aggregate_id', s.run)),
      ...(await rowsBy('audit_logs', 'aggregate_id', s.id)),
      ...(await rowsBy('audit_logs', 'aggregate_id', s.item ?? '')),
    ];
    const before = await rows();
    expect(before).toHaveLength(5);
    await go(c);
    const after = await rows();
    expect(after.map((r) => without(r, 'input_json'))).toEqual(
      before.map((r) => without(r, 'input_json')),
    );
    for (const r of after) {
      expect(JSON.stringify(r.input_json)).toContain('removed');
      expect(JSON.stringify(r.input_json)).not.toContain(no);
    }
  });

  it('a suggestion still open is closed with no decision, and cannot be approved', async () => {
    const c = await customer();
    const talk = await chat(c, { account: c.account, lead: c.lead });
    const open = {
      reply: await suggestion({
        agent: 'agent:concierge',
        type: REPLY,
        state: 'proposed',
        subject: { type: 'account', id: c.account },
        input: {
          entityId: 1,
          threadId: talk.thread,
          accountId: c.account,
          body: `Dear ${c.personName}`,
        },
        thread: talk.thread,
        prompt: c.personName,
      }),
      fact: await suggestion({
        agent: 'agent:concierge',
        type: QUALIFY,
        state: 'proposed',
        subject: { type: 'opportunity', id: c.lead },
        input: facts(c.lead, consumer()),
        prompt: c.personName,
      }),
    };
    const inbox = async () =>
      (
        await Promise.all(
          [c.lead, c.account].map((subjectId) =>
            asPrincipal(exec, (ctx) => listInbox(ctx, { limit: 50, subjectId })),
          ),
        )
      ).flatMap((p) => p.items.map((i) => i.id));
    expect(await inbox()).toEqual(expect.arrayContaining([open.reply.item, open.fact.item]));
    await go(c);
    for (const s of Object.values(open)) {
      expect(await rowOf('inbox_items', s.item ?? '')).toMatchObject({ state: 'done' });
      expect((await rowOf('inbox_items', s.item ?? '')).done_at).not.toBeNull();
      expect(await rowOf('agent_actions', s.id)).toMatchObject({
        state: 'proposed',
        decided_by: null,
        decided_at: null,
      });
      expect(await reasonOf(run(exec, approveInboxItem, { entityId: 1, itemId: s.item }))).toBe(
        'inbox_item_transition_not_allowed',
      );
    }
    const left = await inbox();
    expect(left).not.toContain(open.reply.item);
    expect(left).not.toContain(open.fact.item);
    // The chat opens, with no draft to send.
    expect(
      await asPrincipal(exec, (ctx) =>
        loadConciergeDraft(ctx, { entityId: 1, threadId: talk.thread }),
      ),
    ).toEqual({ draft: null });
  });

  it('every figure of the assistants’ record is as it was', async () => {
    const c = await customer();
    const talk = await chat(c, { account: c.account, lead: c.lead });
    for (const state of STATES) {
      await suggestion({
        agent: 'agent:copilot',
        type: QUALIFY,
        state,
        subject: { type: 'opportunity', id: c.lead },
        input: facts(c.lead, consumer()),
        decided: facts(c.lead, consumer()),
        prompt: c.personName,
      });
    }
    await suggestion({
      agent: 'agent:concierge',
      type: REPLY,
      state: 'edited',
      subject: { type: 'account', id: c.account },
      input: { entityId: 1, threadId: talk.thread, accountId: c.account, body: 'One' },
      decided: { entityId: 1, threadId: talk.thread, accountId: c.account, body: 'Two' },
      thread: talk.thread,
      prompt: 'One',
    });
    // The clean-up moves the dates of what it judges back, so the whole of the record is counted.
    const figures = () =>
      asPrincipal(exec, async ({ tx }) => {
        const filter = {
          entityIds: [1],
          ...promotionWindow(new Date()),
          since: new Date('2000-01-01T00:00:00Z'),
        };
        const by = (x: { agent: string; actionType: string }) => `${x.agent} ${x.actionType}`;
        const sorted = <T extends { agent: string; actionType: string }>(rows: T[]) =>
          rows.sort((a, b) => by(a).localeCompare(by(b)));
        return {
          decisions: sorted(await promotionDecisions(tx, filter)),
          runs: sorted(await promotionRuns(tx, filter)),
        };
      });
    const undone = () =>
      asMigrator(
        (m) => m`select count(*)::int as n from agent_actions where reversed_at is not null`,
      );
    const [before, reversals] = [await figures(), await undone()];
    expect(before.decisions.length).toBeGreaterThan(1);
    await go(c);
    expect(await figures()).toEqual(before);
    expect(await undone()).toEqual(reversals);
  });
});

describe.each(ways)('what we sent on WhatsApp goes as what they sent does, %s', (_way, go) => {
  it('no words are left of either side; that each was sent, when and how, stays', async () => {
    const c = await customer();
    const draft = await suggestion({
      agent: 'agent:concierge',
      type: TASK,
      state: 'approved',
      subject: { type: 'opportunity', id: c.lead },
      input: { entityId: 1, opportunityId: c.lead },
      prompt: 'x',
    });
    const talk = await chat(c, { account: c.account, lead: c.lead, draft: draft.id });
    const before = await rowsBy('whatsapp_messages', 'thread_id', talk.thread);
    expect(before).toHaveLength(9);
    await go(c);
    expect(await placesOf(allOf(c))).toEqual([]);
    const after = await rowsBy('whatsapp_messages', 'thread_id', talk.thread);
    const stays = (rows: Record<string, unknown>[]) =>
      rows
        .map((r) =>
          without(
            r,
            'body_masked',
            'button_payload',
            'template_params',
            'media_summary',
            'provider_message_id',
            'created_at',
          ),
        )
        .sort((a, b) => String(a.id).localeCompare(String(b.id)));
    expect(stays(after)).toEqual(stays(before));
    for (const r of after) {
      expect(r).toMatchObject({ body_masked: null, button_payload: null, template_params: null });
    }
    // WhatsApp's own id of each holds the number: it is a digest of itself now.
    expect(after.map((r) => r.provider_message_id).sort()).toEqual(
      before
        .map((r) =>
          typeof r.provider_message_id === 'string'
            ? providerIdDigest(r.provider_message_id)
            : null,
        )
        .sort(),
    );
    // What the removed file was stays, but for its name.
    expect(after.find((r) => r.id === talk.messages.removed)?.media_summary).toEqual({
      contentType: 'image/jpeg',
      size: 10,
      verdict: 'passed',
    });
    expect(after.find((r) => r.id === talk.messages.drafted)?.drafted_by_agent_action_id).toBe(
      draft.id,
    );
  });

  it('a voice note and a photo removed after it write no name', async () => {
    const c = await customer();
    const talk = await chat(c, { account: c.account, lead: c.lead });
    const [note, photo] = [newId(), newId()];
    // Two files somebody else's copy keeps ready, so their own jobs remove them later.
    const later = async () => {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          for (const [id, type] of [
            [note, 'audio/ogg'],
            [photo, 'image/jpeg'],
          ] as const) {
            await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                        status, created_by, created_at)
              values (${id}, 1, 'whatsapp_media', 'memory', ${`1/whatsapp_media/${id}`}, ${`${c.personName}.x`},
                      ${type}, 10, ${'d'.repeat(64)}, 'ready', ${exec.id}, '2001-06-01')`;
            await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, provider_message_id,
                                                    file_id, created_at)
              values (${id}, 1, ${talk.thread}, 'inbound', 'media', ${`wamid.${id}`}, ${id}, '2001-06-01')`;
          }
        }),
      );
    };
    await go(c);
    await later();
    expect(await run(workers, deleteVoiceNote, { entityId: 1, fileId: note })).toBeDefined();
    await asPrincipal(workers, ({ tx }) =>
      tx.execute(sql`select app.whatsapp_expire_media(1::smallint, 3, array[${photo}]::uuid[], 0)`),
    );
    for (const id of [note, photo]) {
      const { media_summary: summary } = await rowOf('whatsapp_messages', id);
      expect(summary).toMatchObject({ size: 10, verdict: 'passed' });
      expect(Object.keys(summary as object)).not.toContain('name');
    }
  });
});

describe('the last digits of a photo whose bytes went before', () => {
  it.each(ways)('go too, at once or with the next sweep, %s', async (_way, go) => {
    const c = await customer();
    const talk = await chat(c, { account: c.account, lead: c.lead });
    const digits = { aadhaar: ['4321'], bankAccount: [] };
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update files set deleted_at = now(), scan_result = ${tx.json({ mime: 'image/jpeg', lastFour: digits })}
                  where id = ${talk.file}`;
      }),
    );
    await go(c);
    await asPrincipal(workers, ({ tx }) =>
      tx.execute(sql`select app.erased_files_gone(1::smallint, array[${talk.file}]::uuid[])`),
    );
    expect(await rowOf('files', talk.file)).toMatchObject({
      name: 'Erased file',
      scan_result: { mime: 'image/jpeg' },
      bytes_pending: false,
    });
    expect(JSON.stringify(await rowOf('files', talk.file))).not.toContain('4321');
  });
});

describe('the person’s copy', () => {
  it('names the template of each message we sent, with what was filled in', async () => {
    const c = await customer();
    await chat(c, { account: c.account, lead: c.lead });
    const label = `Quote ready ${testTag(6)}`;
    const name = `quote_ready_${testTag(8).toLowerCase()}`;
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`insert into whatsapp_templates (id, entity_id, name, label, category, created_by, updated_by)
          values (${newId()}, 1, ${name}, ${label}, 'utility', ${exec.id}, ${exec.id})`;
        await tx`update whatsapp_messages m set template_name = ${name}
                   from whatsapp_threads t
                  where t.id = m.thread_id and t.account_id = ${c.account} and m.kind = 'template'`;
      }),
    );
    const requestId = await inHand('access', { kind: 'contact', id: c.person });
    const { fileId } = await run<{ fileId: string }>(exec, exportPrivacyRequest, {
      entityId: 1,
      requestId,
    });
    const records = await asPrincipal(workers, ({ tx }) =>
      privacyExportRecords({ tx }, 1, requestId, fileId),
    );
    const sent = records?.messages ?? [];
    expect(sent.find((m) => m.kind === 'template')).toMatchObject({
      direction: 'outbound',
      text: null,
      template: label,
      templateValues: `${c.personName}, SQ/12, ₹1,180.00`,
    });
    // What the person wrote has neither.
    expect(sent.find((m) => m.direction === 'inbound')).toMatchObject({
      template: null,
      templateValues: null,
    });
  });
});

describe('only what is the person’s own', () => {
  /** A second person on the customer, with a number of their own. */
  async function somebodyElse(account: string): Promise<Customer> {
    const other = await customer();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${account}, ${other.person}, 'family', ${exec.id})`;
        await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, created_by)
          values (${newId()}, 1, ${account}, ${PIPELINE_SEED[0]?.id ?? ''}, ${stageId(1, 1)}, ${exec.id})`;
      }),
    );
    return other;
  }

  const everything = async (talk: Chat, made: Suggestion[]) => {
    const rows: unknown[] = [
      await rowsBy('whatsapp_threads', 'id', talk.thread),
      await rowsBy('whatsapp_messages', 'thread_id', talk.thread),
    ];
    for (const s of made) {
      rows.push(
        await rowOf('agent_runs', s.run),
        await rowOf('agent_actions', s.id),
        await rowOf('agent_run_traces', s.trace),
        s.item === null ? null : await rowOf('inbox_items', s.item),
        await rowsBy('audit_logs', 'aggregate_id', s.run),
        await rowsBy('audit_logs', 'aggregate_id', s.id),
        s.item === null ? null : await rowsBy('audit_logs', 'aggregate_id', s.item),
      );
    }
    return rows;
  };

  const drafts = async (account: string, talk: Chat, words: string): Promise<Suggestion[]> =>
    Promise.all(
      (['proposed', 'edited'] as const).map((state) =>
        suggestion({
          agent: 'agent:concierge',
          type: REPLY,
          state,
          subject: { type: 'account', id: account },
          input: { entityId: 1, threadId: talk.thread, accountId: account, body: `Dear ${words}` },
          decided: {
            entityId: 1,
            threadId: talk.thread,
            accountId: account,
            body: `Hello ${words}`,
          },
          thread: talk.thread,
          prompt: `Answer ${words}`,
        }),
      ),
    );

  it('on a customer two people share, one’s chat and drafts go and the other’s stay as they were', async () => {
    const asks = await customer({ gstin: false });
    const stays = await somebodyElse(asks.account);
    const own = await chat(asks, { account: asks.account });
    const theirs = await chat(stays, { account: asks.account });
    const mine = await drafts(asks.account, own, asks.personName);
    const others = await drafts(asks.account, theirs, stays.personName);
    const before = await everything(theirs, others);
    await erase({ kind: 'contact', id: asks.person }, 'keep');
    expect(await everything(theirs, others)).toEqual(before);
    for (const s of mine) {
      expect(await rowsBy('agent_run_traces', 'id', s.trace)).toEqual([]);
      expect((await rowOf('agent_actions', s.id)).input_json).toEqual({
        entityId: 1,
        threadId: own.thread,
        accountId: asks.account,
      });
    }
    expect(
      await placesOf([
        `Dear ${asks.personName}`,
        `Hello ${asks.personName}`,
        `Namaste ${asks.personName}`,
        `Answer ${asks.personName}`,
      ]),
    ).toEqual([]);
  });

  it('a chat somebody chose to keep keeps its words, its drafts and its trace', async () => {
    const phone = `+91${testPhone()}`;
    const asks = await customer({ gstin: false, phone });
    const stays = await somebodyElse(asks.account);
    // The family's one phone: whose chat it is, nobody can tell.
    await asMigrator(
      (m) => m`update contact_phones set e164 = ${phone} where contact_id = ${stays.person}`,
    );
    const shared = await chat(
      { ...asks, personName: 'Anybody', name: 'Anybody' },
      { account: asks.account },
    );
    const made = await drafts(asks.account, shared, 'Anybody');
    const before = (await everything(shared, made)).slice(1);
    await erase({ kind: 'contact', id: asks.person }, 'keep');
    expect((await everything(shared, made)).slice(1)).toEqual(before);
  });

  it('a chat of their number that hangs on another customer goes with its trace, and leaves them theirs', async () => {
    const [c, elsewhere] = [await customer(), await customer()];
    const talk = await chat(c, { account: elsewhere.account });
    const [s] = await drafts(elsewhere.account, talk, c.personName);
    await erase({ kind: 'contact', id: c.person }, 'erase');
    expect(await placesOf(allOf(c))).toEqual([]);
    expect(await rowsBy('agent_run_traces', 'id', s?.trace ?? '')).toEqual([]);
    expect((await placesOf(allOf(elsewhere))).length).toBeGreaterThan(0);
  });

  describe('a chat matched to no customer', () => {
    /** A chat of the person's number that nobody tied to a customer, with its suggestions. */
    const unmatched = async (c: Customer, words = c.personName) => {
      const talk = await chat({ ...c, personName: words }, { account: null });
      return { talk, made: await drafts(newId(), talk, words) };
    };
    const kindsAsked = (asked: { kind: string }[]) => asked.map((i) => i.kind);

    it('found by the person’s number, goes with its messages, file, suggestions and trace', async () => {
      const c = await customer();
      const { talk, made } = await unmatched(c);
      const done = await erase({ kind: 'contact', id: c.person }, 'erase');
      expect(kindsAsked(done.asked)).not.toContain('chat');
      expect(done.erased).toMatchObject({ chats: 1, messages: 8, assistant_drafts: 2 });
      expect(await placesOf(allOf(c))).toEqual([]);
      for (const s of made) expect(await rowsBy('agent_run_traces', 'id', s.trace)).toEqual([]);
      expect(await rowOf('whatsapp_threads', talk.thread)).toMatchObject({ wa_id: null });
      expect(await rowOf('files', talk.file)).toMatchObject({
        name: 'Erased file',
        bytes_pending: true,
      });
    });

    it('on a number somebody else has too, is asked about; kept, it stays whole and the answer says so', async () => {
      const c = await customer();
      const family = await customer({ phone: c.phone });
      const { talk, made } = await unmatched(c, 'Anybody');
      const before = await everything(talk, made);
      const done = await erase({ kind: 'contact', id: c.person }, 'keep');
      expect(kindsAsked(done.asked)).toEqual(['chat']);
      expect(done.asked[0]).toMatchObject({
        recordId: talk.thread,
        closed: null,
        customer: null,
        text: c.name,
      });
      expect(done.kept).toContainEqual({ record: 'chats', count: 1, reason: 'may_be_others' });
      expect(await everything(talk, made)).toEqual(before);
      expect((await placesOf(allOf(family))).length).toBeGreaterThan(0);
    });

    it('on such a number, chosen to be erased, goes, and nothing of the other person with it', async () => {
      const c = await customer();
      const family = await customer({ phone: c.phone });
      const theirs = await rowsBy('contact_phones', 'contact_id', family.person);
      const { talk } = await unmatched(c);
      const done = await erase({ kind: 'contact', id: c.person }, 'erase');
      expect(kindsAsked(done.asked)).toEqual(['chat']);
      expect(done.erased).toMatchObject({ chats: 1, messages: 8, assistant_drafts: 2 });
      expect(await rowOf('whatsapp_threads', talk.thread)).toMatchObject({ wa_id: null });
      expect(await placesOf([c.name, c.personName])).toEqual([]);
      expect(await rowsBy('contact_phones', 'contact_id', family.person)).toEqual(theirs);
    });

    /** The chat and its messages dated 2001; `nobodys`: the number is no customer's any more. */
    const old = async (c: Customer, talk: Chat, nobodys: boolean) =>
      asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          const at = '2001-06-01T00:00:00Z';
          await tx`update whatsapp_threads set created_at = ${at}, updated_at = ${at}, last_inbound_at = ${at}
                    where id = ${talk.thread}`;
          await tx`update whatsapp_messages set created_at = ${at} where thread_id = ${talk.thread}`;
          if (nobodys) {
            await tx`update contact_phones set e164 = ${`+91${testPhone()}`} where contact_id = ${c.person}`;
          }
        }),
      );
    /** The clean-up's last batch of the company: no lead is left to look at. */
    const lastBatch = { entityId: 1, after: { at: '2999-01-01T00:00:00Z', id: newId() } };
    const night = () =>
      run<{ examined: number; chats: number; failedChats: number }>(
        workers,
        anonymiseStaleLeads,
        lastBatch,
      );

    it('goes at the clean-up once nobody wrote for the period and no customer has the number', async () => {
      const [c, busy, known] = [await customer(), await customer(), await customer()];
      const gone = await unmatched(c, 'Somebody Gone');
      const recent = await unmatched(busy);
      const matched = await unmatched(known);
      const due = async () =>
        (await asPrincipal(workers, (ctx) => countStaleLeads(ctx, lastBatch))).chats;
      const others = await due();
      await old(c, gone.talk, true);
      await old(busy, recent.talk, true);
      await old(known, matched.talk, false);
      // One word of ours in the period keeps the chat, as one of theirs would.
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`update whatsapp_messages set created_at = now()
                    where id = ${recent.talk.messages.typed ?? ''}`;
        }),
      );
      const kept = [
        await everything(recent.talk, recent.made),
        await everything(matched.talk, matched.made),
      ];
      expect(await due()).toBe(others + 1);
      expect((await placesOf(['Somebody Gone'])).length).toBeGreaterThan(0);

      expect(await night()).toMatchObject({ examined: 0, chats: others + 1, failedChats: 0 });
      expect(await placesOf(['Somebody Gone'])).toEqual([]);
      // The number stands only where the customer who had it before is on record, as they still are.
      expect(await placesOf([c.phone.slice(1)])).toEqual(['audit_logs.input_json']);
      expect(await rowOf('whatsapp_threads', gone.talk.thread)).toMatchObject({ wa_id: null });
      expect(await rowOf('files', gone.talk.file)).toMatchObject({ bytes_pending: true });
      expect(await rowsBy('audit_logs', 'aggregate_id', gone.talk.thread)).toMatchObject([
        { command: 'crm.lead.anonymise', aggregate_type: 'whatsapp_thread' },
      ]);
      expect([
        await everything(recent.talk, recent.made),
        await everything(matched.talk, matched.made),
      ]).toEqual(kept);
      // Another night finds nothing left to do.
      expect(await night()).toMatchObject({ chats: 0, failedChats: 0 });
    });

    /** A stale chat nobody is tied to, and what it holds. */
    const due = async (words: string) => {
      const c = await customer();
      const { talk } = await unmatched(c, words);
      await old(c, talk, true);
      return { talk, words };
    };
    const numberOf = async (talk: Chat) => (await rowOf('whatsapp_threads', talk.thread)).wa_id;
    /** A transaction held open until it is told to end. */
    const hold = async (work: (tx: Tx) => Promise<unknown>) => {
      let end: () => void = () => undefined;
      let held: () => void = () => undefined;
      const ending = new Promise<void>((done) => (end = done));
      const holding = new Promise<void>((done) => (held = done));
      const over = asMigrator((m) =>
        m.begin(async (tx) => {
          await work(tx);
          held();
          await ending;
        }),
      );
      await Promise.race([holding, over]);
      return { end, over };
    };

    it('goes in the company of the night alone, and no more in one than it is told', async () => {
      await night();
      const [one, two, elsewhere] = [
        await due('First Due'),
        await due('Second Due'),
        await due('Due Elsewhere'),
      ];
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`update whatsapp_threads set entity_id = 2 where id = ${elsewhere.talk.thread}`;
        }),
      );
      const chats = (limit: number) =>
        asPrincipal(workers, async ({ tx }) => {
          const [row] = (await tx.execute(
            sql`select array(select s from app.stale_chats(1::smallint, ${MONTHS}, ${limit}) s) as due,
                       app.anonymise_stale_chats(1::smallint, ${MONTHS}, ${limit}) as gone`,
          )) as unknown as { due: string[]; gone: { chats: string[] } }[];
          return row;
        });
      const [first, second, third] = [await chats(1), await chats(1), await chats(10)];
      for (const x of [first, second]) {
        expect(x?.due).toHaveLength(1);
        expect(x?.gone.chats).toEqual(x?.due);
      }
      expect([first?.due[0], second?.due[0]].sort()).toEqual(
        [one.talk.thread, two.talk.thread].sort(),
      );
      expect(third?.due).toEqual([]);
      expect(await numberOf(elsewhere.talk)).not.toBeNull();
      await asMigrator(
        (m) => m`update whatsapp_threads set wa_id = null where id = ${elsewhere.talk.thread}`,
      );
    });

    it('is passed by while somebody writes in it, and is looked at again once the night holds it', async () => {
      await night();
      const first = await due('Held First');
      const later = await due('Written To');
      // Somebody is writing in the first: the night does not wait for them.
      const writing = await hold(
        (tx) => tx`select id from whatsapp_threads where id = ${first.talk.thread} for update`,
      );
      expect(await night()).toMatchObject({ chats: 1, failedChats: 0 });
      writing.end();
      await writing.over;
      expect(await numberOf(first.talk)).not.toBeNull();
      expect(await numberOf(later.talk)).toBeNull();

      // Chosen, and written to while the night is still at the one before it.
      const last = await due('Written Since');
      const file = await hold(
        (tx) => tx`select id from files where id = ${first.talk.file} for update`,
      );
      const running = night();
      await new Promise((done) => setTimeout(done, 400));
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`update whatsapp_messages set created_at = now()
                    where id = ${last.talk.messages.theirs ?? ''}`;
        }),
      );
      file.end();
      await file.over;
      expect(await running).toMatchObject({ chats: 1, failedChats: 0 });
      expect(await numberOf(first.talk)).toBeNull();
      expect(await numberOf(last.talk)).not.toBeNull();
      expect((await placesOf([last.words])).length).toBeGreaterThan(0);
    });

    it('that fails changes nothing, is counted and recorded, and holds up no other', async () => {
      await night();
      const [fails, goes] = [await due('Fails Tonight'), await due('Goes Tonight')];
      await asMigrator(async (m) => {
        await m.unsafe(`create or replace function public.chat_test_refuse() returns trigger language plpgsql as $$
          begin
            if new.id = '${fails.talk.thread}'::uuid then raise exception 'refused for %', old.wa_id; end if;
            return new;
          end $$`);
        await m.unsafe(`create trigger chat_test_refuse before update on whatsapp_threads
          for each row execute function public.chat_test_refuse()`);
      });
      try {
        expect(await night()).toMatchObject({ chats: 1, failedChats: 1 });
      } finally {
        await asMigrator(async (m) => {
          await m.unsafe('drop trigger chat_test_refuse on whatsapp_threads');
          await m.unsafe('drop function public.chat_test_refuse()');
        });
      }
      const [noted] = await asMigrator(
        (m) => m<{ rows_affected: number; error: string | null }[]>`
          select rows_affected, error from retention_runs
           where job = 'chats-anonymise' order by started_at desc limit 1`,
      );
      // By its code, never with the number the refusal names.
      expect(noted).toEqual({ rows_affected: 1, error: 'failed with code P0001 for 1 chat' });
      expect(await numberOf(goes.talk)).toBeNull();
      expect(await numberOf(fails.talk)).not.toBeNull();
      expect((await placesOf([fails.words])).length).toBeGreaterThan(0);
      expect(await night()).toMatchObject({ chats: 1, failedChats: 0 });
    });

    it('the setting for a number that said STOP is the same in the database', async () => {
      const [row] = await asMigrator(
        (m) => m<{ keeps: boolean }[]>`select app.keeps_stopped_numbers() as keeps`,
      );
      expect(row?.keeps).toBe(WORKSHOP_DEFAULTS.whatsapp.keepStoppedNumbers);
    });

    it.each([
      ['the clean-up', false],
      ['the clean-up', true],
      ['the erasure', false],
      ['the erasure', true],
    ] as const)(
      'a STOP said in it, after %s, is kept only when the setting says so (%s)',
      async (way, keeps) => {
        const [said, quiet] = [await customer(), await customer()];
        const chats = [await unmatched(said), await unmatched(quiet)];
        if (way === 'the clean-up') {
          for (const [i, c] of [said, quiet].entries()) {
            const made = chats[i];
            if (made !== undefined) await old(c, made.talk, true);
          }
        }
        const requests =
          way === 'the erasure'
            ? [
                await inHand('erasure', { kind: 'contact', id: said.person }),
                await inHand('erasure', { kind: 'contact', id: quiet.person }),
              ]
            : [];
        const undone = new Error('taken back');
        await expect(
          asMigrator((m) =>
            m.begin(async (tx) => {
              await tx.unsafe(`create or replace function app.keeps_stopped_numbers() returns boolean
                language sql immutable set search_path = '' as 'select ${String(keeps)}'`);
              await tx`update whatsapp_threads set opted_out_at = '2001-06-01' where id = ${chats[0]?.talk.thread ?? ''}`;
              const who = way === 'the erasure' ? exec : workers;
              await tx`select set_config('app.user_id', ${who.id}, true), set_config('app.entity_ids', '{1}', true),
                              set_config('app.permissions', 'privacy.write:entity,crm.retention.run:entity', true)`;
              if (way === 'the clean-up') {
                await tx`select app.anonymise_stale_chats(1::smallint, 24, 500)`;
              }
              for (const id of requests) {
                await tx`select app.erase_privacy_subject(1::smallint, ${id}::uuid)`;
              }
              const rows = await tx<{ wa_id: string | null; digest: string | null }[]>`
                select t.wa_id, t.stopped_digest as digest from whatsapp_threads t
                  join unnest(${chats.map((c) => c.talk.thread)}::uuid[]) with ordinality g(id, n) on g.id = t.id
                 order by g.n`;
              expect(rows.map((r) => r.wa_id)).toEqual([null, null]);
              // A digest of the number alone, with no key, would be found by trying every number.
              const plain = createHash('sha256').update(said.phone.slice(1)).digest('hex');
              expect(rows.map((r) => r.digest)).toEqual([
                keeps ? expect.stringMatching(/^sha256:[0-9a-f]{64}$/) : null,
                null,
              ]);
              expect(rows[0]?.digest ?? '').not.toContain(plain);
              // Whoever comes back with the number is written to, or not.
              for (const [c, stopped] of [
                [said, keeps],
                [quiet, false],
              ] as const) {
                const [asked] = await tx<{ out: boolean }[]>`
                  select app.whatsapp_number_opted_out(${c.phone}, null) as out`;
                expect(asked?.out).toBe(stopped);
              }
              throw undone;
            }),
          ),
        ).rejects.toBe(undone);
      },
    );
  });

  it('erasing or cleaning a second time changes nothing more', async () => {
    const c = await customer();
    const talk = await chat(c, { account: c.account, lead: c.lead });
    const made = await drafts(c.account, talk, c.personName);
    await erase({ kind: 'contact', id: c.person }, 'erase');
    const before = await everything(talk, made);
    await age(c.account);
    await answerOf([c.lead]);
    const dates = (rows: unknown) =>
      JSON.parse(JSON.stringify(rows), (key, value: unknown) =>
        key.endsWith('_at') ? null : value,
      ) as unknown;
    expect(dates(await everything(talk, made))).toEqual(dates(before));
  });
});

describe('nothing is written after the person is gone', () => {
  const replyRun = (c: Customer, talk: Chat) => ({
    entityId: 1,
    agent: 'agent:concierge' as const,
    purpose: 'whatsapp_reply' as const,
    actionType: REPLY,
    model: 'claude-sonnet-5-5',
    tokensIn: 30,
    tokensOut: 12,
    costPaise: 1,
    durationMs: 14,
    ended: 'completed' as const,
    trace: [
      { model: 'm', system: 's', prompt: `Answer ${c.personName}`, answer: `Dear ${c.personName}` },
    ],
    proposal: {
      input: {
        entityId: 1,
        threadId: talk.thread,
        accountId: c.account,
        body: `Dear ${c.personName}`,
      },
      subjectType: 'account' as const,
      subjectId: c.account,
      assigneeId: caller,
    },
  });

  const file = (c: Customer, talk: Chat) =>
    withRequestContext(
      agentPrincipal('agent:concierge', 1),
      { agentThreadId: talk.thread },
      (context) => runCommand(recordAgentRun, { context, audit, outbox }, replyRun(c, talk)),
    );

  it('the audit trail never takes the words, of a reply filed or of one a person changed', async () => {
    const c = await customer();
    const talk = await chat(c, { account: c.account, lead: c.lead });
    const filed = await file(c, talk);
    const [row] = await rowsBy('audit_logs', 'aggregate_id', filed.actionId ?? '');
    expect(row?.input_json).toMatchObject({
      actionType: REPLY,
      trace: { calls: 1 },
      proposal: { subjectId: c.account, input: { threadId: talk.thread, leftOut: ['body'] } },
    });
    expect(JSON.stringify(row)).not.toContain(c.personName);
  });

  it.each(ways)('a reply read before and filed after is refused, %s', async (_way, go) => {
    const c = await customer();
    const talk = await chat(c, { account: c.account, lead: c.lead });
    await file(c, talk);
    await go(c);
    await expect(file(c, talk)).rejects.toMatchObject({ code: 'validation_failed' });
    expect(await placesOf(allOf(c))).toEqual([]);
  });

  it('the run is kept as failed, without the chat it read', async () => {
    const c = await customer();
    const talk = await chat(c, { account: c.account, lead: c.lead });
    // A run asks the model only under a spend cap somebody set.
    const cap = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into agent_configs (id, agent, action_type, entity_id, autonomy, daily_spend_cap_paise, created_by)
                 values (${cap}, 'agent:concierge', null, 1, 'suggest', 1000000, ${exec.id})`,
    );
    try {
      const answer = await runAgentStep(
        {
          agent: 'agent:concierge',
          actionType: QUALIFY,
          purpose: 'whatsapp_reply',
          entityId: 1,
          eventId: newId(),
          threadId: talk.thread,
          subject: { type: 'opportunity', id: c.lead },
          decide: async (model) => {
            await model.complete({
              system: 'You read the chat.',
              untrusted: [{ source: 'whatsapp', text: `I am ${c.personName}` }],
              question: 'What does the farmer need?',
              maxTokens: 10,
            });
            // The person is erased while the model thinks.
            await erase({ kind: 'contact', id: c.person }, 'erase');
            return {
              input: facts(c.lead, consumer()),
              subjectType: 'opportunity',
              subjectId: c.lead,
              assigneeId: caller,
            };
          },
        },
        {
          provider: createAiProvider({
            claude: fakeModelTransport([fakeReply(`Hello ${c.personName}`)]),
            voyage: undefined,
            keyValue: memoryKeyValue(),
            logger: memoryLogger(),
            sleep: () => Promise.resolve(),
          }),
          logger: memoryLogger(),
        },
      );
      expect(answer).toMatchObject({ outcome: 'failed', actionId: null });
      expect(await rowsBy('agent_runs', 'id', answer.runId)).toHaveLength(1);
      expect(await rowsBy('agent_run_traces', 'run_id', answer.runId)).toEqual([]);
      expect(await placesOf(allOf(c))).toEqual([]);
    } finally {
      await asMigrator((m) => m`delete from agent_configs where id = ${cap}`);
    }
  });

  /** What a promise answers within a moment, or that it still waits. */
  const soon = (promise: Promise<unknown>) =>
    Promise.race([
      promise.then(
        () => 'answered',
        () => 'refused',
      ),
      new Promise<string>((done) => setTimeout(done, 700, 'waits')),
    ]);

  it.each(['asked for', 'at the clean-up'] as const)(
    'a reply filed while the records go waits, and is refused; taken back, it is filed (%s)',
    async (way) => {
      for (const end of ['commit', 'rollback'] as const) {
        const c = await customer();
        const talk = await chat(c, { account: c.account, lead: c.lead });
        const request =
          way === 'asked for' ? await inHand('erasure', { kind: 'contact', id: c.person }) : '';
        if (way === 'at the clean-up') await age(c.account);
        const undone = new Error('taken back');
        let filed: Promise<string> = Promise.resolve('');
        const going = asMigrator((m) =>
          m.begin(async (tx) => {
            const who = way === 'asked for' ? exec : workers;
            await tx`select set_config('app.user_id', ${who.id}, true), set_config('app.entity_ids', '{1}', true),
                            set_config('app.permissions', 'privacy.write:entity,crm.retention.run:entity', true)`;
            if (way === 'asked for') {
              await tx`select app.erase_privacy_subject(1::smallint, ${request}::uuid)`;
            } else {
              const [row] = await tx<{ result: CleanUp }[]>`
                select app.anonymise_stale_leads(1::smallint, ${MONTHS}, array[${c.lead}]::uuid[], array[]::uuid[]) as result`;
              expect(row?.result).toMatchObject({ failed: 0, leads: [{ id: c.lead }] });
            }
            filed = file(c, talk).then(
              () => 'filed',
              (e: unknown) => (e as { code?: string }).code ?? String(e),
            );
            expect(await soon(filed)).toBe('waits');
            if (end === 'rollback') throw undone;
          }),
        );
        if (end === 'rollback') await expect(going).rejects.toBe(undone);
        else await going;
        expect(await filed).toBe(end === 'commit' ? 'validation_failed' : 'filed');
        expect((await placesOf(allOf(c))).length > 0).toBe(end === 'rollback');
      }
    },
  );

  it.each(['lead', 'chat'] as const)(
    'a suggestion that names only the %s, with no trace, waits for an erasure under way and is refused',
    async (names) => {
      const c = await customer();
      const talk = await chat(c, { account: null });
      const request = await inHand('erasure', { kind: 'contact', id: c.person });
      const input =
        names === 'lead'
          ? facts(c.lead, consumer())
          : { entityId: 1, threadId: talk.thread, body: `Dear ${c.personName}` };
      const agent = AGENT_PRINCIPAL_IDS['agent:concierge'];
      // As the table takes it, whatever the command before it held.
      const filing = () =>
        asMigrator((m) =>
          m.begin(async (tx) => {
            const [agentRun, type] = [newId(), names === 'lead' ? QUALIFY : REPLY];
            await tx`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, request_id)
              values (${agentRun}, 1, 'agent:concierge', ${agent}, 'assistants suite', ${type}, 'proposed', ${agentRun})`;
            await tx`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state, created_by)
              values (${newId()}, 1, ${agentRun}, 'agent:concierge', ${type}, ${tx.json(input)}, 'needs_approval',
                      'proposed', ${agent})`;
          }),
        ).then(
          () => 'filed',
          (e: unknown) => (e as { constraint_name?: string }).constraint_name ?? String(e),
        );
      let filed: Promise<string> = Promise.resolve('');
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`select set_config('app.user_id', ${exec.id}, true), set_config('app.entity_ids', '{1}', true),
                          set_config('app.permissions', 'privacy.write:entity', true)`;
          await tx`select app.erase_privacy_subject(1::smallint, ${request}::uuid)`;
          filed = filing();
          expect(await soon(filed)).toBe('waits');
        }),
      );
      expect(await filed).toBe('agent_action_records_gone');
      expect(await placesOf(allOf(c))).toEqual([]);
    },
  );

  it('records that go while a reply is being filed take it too, or wait for another night', async () => {
    for (const way of ['asked for', 'at the clean-up'] as const) {
      const c = await customer();
      const talk = await chat(c, { account: c.account, lead: c.lead });
      await age(c.account);
      let release: () => void = () => undefined;
      const gate = new Promise<void>((done) => (release = done));
      let ready: () => void = () => undefined;
      const written = new Promise<void>((done) => (ready = done));
      const filing = withRequestContext(
        agentPrincipal('agent:concierge', 1),
        { agentThreadId: talk.thread },
        async (context) => {
          await runCommand(recordAgentRun, { context, audit, outbox }, replyRun(c, talk));
          ready();
          await gate;
        },
      );
      await Promise.race([written, filing]);
      if (way === 'asked for') {
        const erasing = erase({ kind: 'contact', id: c.person }, 'erase');
        expect(await soon(erasing)).toBe('waits');
        release();
        await filing;
        await erasing;
      } else {
        expect(await clean(c.lead)).toEqual([]);
        release();
        await filing;
        // The assistant's reply was contact: the customer stays until that is old as well.
        expect(await clean(c.lead)).toEqual([]);
        await age(c.account);
        expect(await clean(c.lead)).toEqual([c.lead]);
      }
      expect(await placesOf(allOf(c))).toEqual([]);
    }
  });
});

describe('the two ways empty one list', () => {
  it('the keys the database takes out are the ones the contract names', async () => {
    const [row] = await asMigrator(
      (m) => m<{ keys: string[] }[]>`select app.assistant_word_keys() as keys`,
    );
    expect([...(row?.keys ?? [])].sort()).toEqual([...ASSISTANT_WORD_KEYS].sort());
  });

  it('twins with the same records, one erased and one cleaned, are left with the same', async () => {
    const twin = async () => {
      const c = await customer();
      const no = consumer();
      const talk = await chat(c, { account: c.account, lead: c.lead });
      for (const state of STATES) {
        await suggestion({
          agent: 'agent:concierge',
          type: QUALIFY,
          state,
          subject: { type: 'opportunity', id: c.lead },
          input: facts(c.lead, no),
          decided: facts(c.lead, no),
          prompt: no,
        });
      }
      return { c, no, talk };
    };
    const shape = async ({ c, no, talk }: Awaited<ReturnType<typeof twin>>) => ({
      places: await placesOf(allOf(c, no)),
      actions: (
        await asMigrator(
          (m) => m<{ state: string; input: object; decided: object | null }[]>`
            select state, input_json - 'opportunityId' as input, decided_input_json - 'opportunityId' as decided
              from agent_actions where input_json ->> 'opportunityId' = ${c.lead} order by id`,
        )
      ).map((r) => ({ ...r })),
      messages: (await rowsBy('whatsapp_messages', 'thread_id', talk.thread))
        .map((r) => [
          r.direction,
          r.kind,
          r.status,
          r.template_name,
          r.body_masked,
          r.template_params,
        ])
        .map((r) => JSON.stringify(r))
        .sort(),
    });
    const [asked, quiet] = [await twin(), await twin()];
    await WAYS['asked for'](asked.c);
    await WAYS['at the clean-up'](quiet.c);
    const left = await shape(quiet);
    expect(await shape(asked)).toEqual(left);
    expect(left.places).toEqual([]);
  });
});
