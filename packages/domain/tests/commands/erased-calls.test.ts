import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type AgentRoleKey,
  type Principal,
} from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  closeDb,
  createTestUser,
  testPhone,
  testTag,
  whatsappChannel,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { summariseCall, type SummariseDeps } from '../../src/ai/copilot/summarise-call';
import { createAiProvider } from '../../src/ai/provider';
import { agentPrincipal } from '../../src/ai/runtime';
import { fakeModelTransport, fakeReply } from '../../src/ai/transport';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { recordAgentRun } from '../../src/commands/agents/record-run';
import { erasePrivacyRequest } from '../../src/commands/privacy/requests';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { memoryFileStore, sha256Hex } from '../../src/ports/file-store';
import { memoryKeyValue } from '../../src/ports/key-value';
import { memoryLogger } from '../../src/ports/logger';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { heldCommand, meets } from '../held-command';
import {
  customer,
  erase,
  erasureExecutive,
  inHand,
  itemsOf,
  choose,
  placesOf,
  rowsOf,
  seenNow,
  type Customer,
} from './erasure-support';
import { workers } from './retention-support';

/**
 * What an assistant made of one person's call or chat goes with that person, though the enquiry it
 * is about stays another's: the suggestions, their inbox items, the trace that holds the whole
 * transcript, and the summary; and none of them is written once the person is gone, by a run that
 * was still asking the model.
 */

afterAll(async () => {
  await asMigrator((m) => m`delete from agent_configs where id = any (${configs}::uuid[])`);
  await closeDb();
});
vi.setConfig({ testTimeout: 60_000 });

let exec: Principal;
let owner: string;
let channel: string;
const configs: string[] = [];

/** The Co-pilot and the Concierge propose, for a person to approve, in company 1. */
beforeAll(async () => {
  exec = await erasureExecutive();
  channel = (await whatsappChannel(1)).channelId;
  owner = (await createTestUser([{ entityId: 1, roleKey: 'tele_caller_lc' }])).id;
  await asMigrator(async (m) => {
    await m`insert into caller_profiles (id, user_id, entity_id, is_converter, presence, updated_by)
      values (${newId()}, ${owner}, 1, true, 'present', ${owner})`;
    for (const agent of ['agent:copilot', 'agent:concierge']) {
      await m`delete from agent_configs where agent = ${agent} and entity_id = 1`;
      for (const type of [null, 'crm.lead.qualification.set', 'crm.task.create']) {
        const id = newId();
        configs.push(id);
        await m`insert into agent_configs (id, agent, action_type, entity_id, autonomy, daily_spend_cap_paise, created_by)
          values (${id}, ${agent}, ${type}, 1, ${type === null ? null : 'needs_approval'},
                  ${type === null ? 1_000_000 : null}, ${exec.id})`;
      }
    }
  });
});

/** A customer whose enquiry is `stays`'s, with a second person `asks` on it. */
async function twoPeople(): Promise<{ stays: Customer; asks: Customer }> {
  const stays = await customer({ gstin: false });
  const own = await customer({ gstin: false });
  await asMigrator(async (m) => {
    await m`insert into account_contacts (account_id, contact_id, role, created_by)
      values (${stays.account}, ${own.person}, 'family', ${exec.id})`;
    await m`update opportunities set owner_id = ${owner} where id = ${stays.lead}`;
  });
  return { stays, asks: { ...own, account: stays.account, lead: stays.lead } };
}

interface Call {
  id: string;
  store: ReturnType<typeof memoryFileStore>;
  /** Found nowhere but in what was said on this call. */
  mark: string;
  consumerNo: string;
  who: Customer;
}

/** A dial to this person on the enquiry, answered, ended and recorded. */
async function recordedCall(who: Customer): Promise<Call> {
  const [id, file] = [newId(), newId()];
  const store = memoryFileStore();
  const key = `1/call_recording/${file}.wav`;
  const bytes = new TextEncoder().encode(`recording ${file}`);
  await store.put(key, bytes, 'audio/wav');
  await asMigrator(async (m) => {
    await m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, scan_result, created_by)
      values (${file}, 1, 'call_recording', ${store.bucket}, ${key}, 'call-recording.wav', 'audio/wav', ${bytes.length},
              ${sha256Hex(bytes)}, 'ready', '{"scanner":"none"}'::jsonb, ${SYSTEM_WORKERS_PRINCIPAL_ID})`;
    await m`insert into provider_calls (id, entity_id, opportunity_id, contact_phone_id, caller_id, direction, series,
                                        purpose, status, started_at, ended_at, duration_s, recording_file_id)
      select ${id}, 1, ${who.lead}, p.id, ${owner}, 'outbound', '160', 'service', 'completed',
             now() - interval '14 minutes', now() - interval '10 minutes', 240, ${file}
        from contact_phones p where p.contact_id = ${who.person}`;
  });
  return {
    id,
    store,
    mark: `Said ${testTag(10)}`,
    consumerNo: `4417${testPhone().slice(-8)}`,
    who,
  };
}

/** The real summary of the call; `during` runs while the model answers, once. */
function summarise(call: Call, during: () => Promise<unknown> = () => Promise.resolve()) {
  const due = `${istCalendarDate(new Date(Date.now() + 86_400_000))}T11:00:00+05:30`;
  const name = call.who.personName;
  const answered = fakeModelTransport([
    fakeReply(
      JSON.stringify({
        note: `${name} needs a pump. ${call.mark}.`,
        facts: { pumpDepthFt: 187 },
        outcome: null,
        followUp: { dueAt: due, title: `Ring ${name}, ${call.mark}`.slice(0, 80) },
        template: null,
      }),
    ),
  ]);
  const claude: typeof answered = {
    ...answered,
    async complete(...args: Parameters<typeof answered.complete>) {
      await during();
      return answered.complete(...args);
    },
  };
  const deps: SummariseDeps = {
    provider: createAiProvider({
      claude,
      voyage: undefined,
      keyValue: memoryKeyValue(),
      logger: memoryLogger(),
      sleep: () => Promise.resolve(),
    }),
    keyValue: memoryKeyValue(),
    logger: memoryLogger(),
    platform: workers,
    store: call.store,
    transcriber: {
      vendor: 'fake',
      paisePerHour: 3_000,
      durationMs: () => 60_000,
      transcribe: (_bytes, options) => {
        options.sent?.(60_000);
        return Promise.resolve(
          `Namaste, main ${name}. ${call.mark}. Bore 187 feet, consumer ${call.consumerNo}.`,
        );
      },
    },
    hosted: false,
  };
  return summariseCall({ eventId: newId(), entityId: 1, providerCallId: call.id }, deps);
}

const erasePerson = (c: Customer) => erase({ kind: 'contact', id: c.person }, 'keep');
/** What only this call could have told. */
const toldBy = (call: Call) => [call.mark, call.who.personName, call.consumerNo];

/**
 * Where these are left, but for a command's answer kept for its repeat: a copy in transit, gone after
 * seven days, as what a person typed is.
 */
const kept = async (values: string[]) =>
  (await placesOf(values)).filter((place) => place !== 'idempotency_keys.response_json');

/** Everything recorded of a call's summary, whole. */
async function madeOf(call: Call) {
  return asMigrator(async (m) => ({
    actions:
      await m`select * from agent_actions where input_json::text like ${`%${call.mark}%`} order by id`,
    traces:
      await m`select * from agent_run_traces where calls_json::text like ${`%${call.mark}%`} order by id`,
    notes: await rowsOf('copilot_notes', 'provider_call_id', call.id),
  }));
}

describe('a recorded call of one of two people on a customer', () => {
  it('goes with its summary, its suggestions and the trace that holds the transcript', async () => {
    const { stays, asks } = await twoPeople();
    const [theirs, others] = [await recordedCall(asks), await recordedCall(stays)];
    await summarise(theirs);
    await summarise(others);
    const before = await madeOf(others);
    expect(before.actions.length + before.notes.length).toBeGreaterThan(1);
    expect(before.traces.length).toBeGreaterThan(0);
    expect(await placesOf([theirs.mark])).toEqual(
      expect.arrayContaining([
        'agent_actions.input_json',
        'agent_run_traces.calls_json',
        'copilot_notes.body',
      ]),
    );

    await erasePerson(asks);
    expect(await kept(toldBy(theirs))).toEqual([]);
    // The facts are figures, which no search finds by itself: they are of the one call alone now.
    const facts = await asMigrator(
      (m) => m<{ facts: unknown }[]>`
        select a.input_json -> 'facts' as facts from agent_actions a
         where a.input_json ->> 'opportunityId' = ${stays.lead}
           and a.action_type = 'crm.lead.qualification.set' order by a.created_at`,
    );
    expect(facts.map((f) => f.facts)).toEqual([null, { pumpDepthFt: 187 }]);
    const open = await asMigrator(
      (m) => m`select 1 from inbox_items i join agent_actions a on a.id = i.agent_action_id
                where i.subject_id = ${stays.lead} and i.state = 'open'`,
    );
    expect(open).toHaveLength(2);
    expect(await madeOf(others)).toEqual(before);
  });

  it('erased while the model answers: nothing of the call is written, and its run is kept as failed', async () => {
    const { asks } = await twoPeople();
    const call = await recordedCall(asks);
    const done = await summarise(call, () => erasePerson(asks));
    expect(await kept(toldBy(call))).toEqual([]);
    expect(await rowsOf('copilot_notes', 'provider_call_id', call.id)).toEqual([]);
    const runs = 'runs' in done ? Object.values(done.runs) : [];
    expect(runs.map((r) => r.outcome)).toEqual(['failed', 'failed', 'nothing_to_do']);
    // And at the next delivery, which finds no recording, nothing more.
    await summarise(call);
    expect(await kept(toldBy(call))).toEqual([]);
  });

  it('erased while its suggestion is being filed: the erasure waits, and takes it', async () => {
    const { asks } = await twoPeople();
    const call = await recordedCall(asks);
    const requestId = await inHand('erasure', { kind: 'contact', id: asks.person });
    for (const item of await itemsOf(requestId)) await choose(requestId, item, 'keep');
    const seen = await seenNow(requestId);
    const filing = await heldCommand(agentPrincipal('agent:copilot', 1), recordAgentRun, {
      ...runOf('agent:copilot', asks, call.mark),
      providerCallId: call.id,
    });
    const met = await meets(filing, () =>
      runCommandAs(exec, { entityId: 1, requestId, confirm: true, seen }),
    );
    expect(met).toMatchObject({ waited: true, refused: undefined });
    expect(await kept(toldBy(call))).toEqual([]);
  });
});

const runCommandAs = (who: Principal, input: unknown) =>
  withRequestContext(who, {}, (context) =>
    runCommand(erasePrivacyRequest, { context, audit, outbox }, input),
  );

/** A run about the enquiry that read what this person said. */
const runOf = (agent: AgentRoleKey, about: Customer, mark: string) => ({
  entityId: 1,
  agent,
  purpose: 'copilot_summary' as const,
  actionType: 'crm.lead.qualification.set',
  model: 'claude-haiku-5-5',
  tokensIn: 30,
  tokensOut: 12,
  costPaise: 1,
  durationMs: 14,
  ended: 'completed' as const,
  subject: { type: 'opportunity' as const, id: about.lead },
  trace: [{ model: 'm', system: 's', prompt: `${about.personName} ${mark}`, answer: mark }],
  proposal: {
    input: { entityId: 1, opportunityId: about.lead, facts: { discomConsumerNo: mark.slice(5) } },
    subjectType: 'opportunity' as const,
    subjectId: about.lead,
    assigneeId: owner,
  },
});

describe('what an assistant found in one person’s chat, on an enquiry that stays', () => {
  const file = (thread: string, about: Customer, mark: string) =>
    withRequestContext(agentPrincipal('agent:concierge', 1), { agentThreadId: thread }, (context) =>
      runCommand(
        recordAgentRun,
        { context, audit, outbox },
        { ...runOf('agent:concierge', about, mark), purpose: 'whatsapp_reply' },
      ),
    );

  it('goes with the chat, and is refused once the chat is gone', async () => {
    const { stays, asks } = await twoPeople();
    const thread = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id, contact_phone_id,
                                             opportunity_id, last_inbound_at, created_by)
        select ${thread}, 1, ${channel}, ${asks.phone.slice(1)}, ${asks.account}, p.id, ${asks.lead}, now(), ${exec.id}
          from contact_phones p where p.contact_id = ${asks.person}`,
    );
    const mark = `Said ${testTag(10)}`;
    await file(thread, asks, mark);
    expect(await placesOf([mark.slice(5)])).toContain('agent_actions.input_json');
    await erasePerson(asks);
    expect(await kept([mark.slice(5), asks.personName])).toEqual([]);

    // The same run again, by a worker that read the chat before: the enquiry is still there.
    const [lead] = await asMigrator(
      (m) => m`select 1 from opportunities where id = ${stays.lead} and anonymised_at is null`,
    );
    expect(lead).toBeDefined();
    await expect(file(thread, asks, mark)).rejects.toMatchObject({ code: 'validation_failed' });
    expect(await kept([mark.slice(5), asks.personName])).toEqual([]);
  });
});
