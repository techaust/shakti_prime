import {
  DispositionNextActionSchema,
  newId,
  type LogCallResultDto,
  type OutcomeEffect,
  type Principal,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  stageId,
  testPhone,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { logCall } from '../../src/commands/calls/log-call';
import { createLead } from '../../src/commands/crm/create-lead';
import { nurtureOpportunity } from '../../src/commands/crm/nurture-opportunity';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { loadCallLead } from '../../src/queries/calls/call-queue';

// What the calling screen says an outcome will do (`outcomeEffect()`), held against what
// `calls.call.log` then does with it, outcome by outcome and in every state a lead is called in.
// The leads are company 3's, in its commercial pipeline, with an outcome list of this run's own.

const ENTITY = 3;
const SEGMENT = 'commercial_epc';
const ist = (local: string): Date => new Date(`${local}+05:30`);
const OUTCOMES = Object.fromEntries(
  DispositionNextActionSchema.options.map((action) => [action, newId()]),
);

let caller: Principal;

function run<T>(command: AnyCommand, input: unknown, now: Date): Promise<T> {
  return asPrincipal(caller, (context) =>
    runCommand(command, { context, audit, outbox, now }, input),
  ) as Promise<T>;
}

async function newLead(stage = 1): Promise<{ entityId: number; opportunityId: string }> {
  const { id } = await run<{ id: string }>(
    createLead,
    {
      entityId: ENTITY,
      pipelineKey: SEGMENT,
      contact: { name: 'Outcome customer', phone: testPhone() },
      account: { type: 'business' },
      site: { type: 'rooftop', village: 'Outcome village', pin: '303604' },
    },
    new Date(),
  );
  await asMigrator(
    (m) => m`update opportunities set stage_id = ${stageId(3, stage)} where id = ${id}`,
  );
  return { entityId: ENTITY, opportunityId: id };
}

type Lead = Awaited<ReturnType<typeof newLead>>;

/** What the workspace says each outcome will do now. */
async function effects(lead: Lead, now: Date): Promise<Record<string, OutcomeEffect>> {
  const shown = await asPrincipal(caller, (ctx) => loadCallLead(ctx, lead, now));
  expect(shown.dispositions).toHaveLength(DispositionNextActionSchema.options.length);
  return Object.fromEntries(shown.dispositions.map((d) => [d.nextAction, d.effect]));
}

const press = (lead: Lead, outcome: string, now: Date, extra: object = {}) =>
  run<LogCallResultDto>(logCall, { ...lead, dispositionId: OUTCOMES[outcome], ...extra }, now);

const nextNurtureCall = async (lead: Lead, after: Date): Promise<string | null> => {
  const [row] = await asMigrator(
    (m) => m<{ due_at: Date }[]>`select due_at from tasks
                                  where opportunity_id = ${lead.opportunityId} and kind = 'nurture'
                                    and state = 'open' and due_at > ${after}
                                  order by due_at limit 1`,
  );
  return row?.due_at.toISOString() ?? null;
};

beforeAll(async () => {
  caller = await createTestPrincipal('tele_caller_lc', [ENTITY]);
  await asMigrator(async (m) => {
    await m`update call_dispositions set archived_at = now()
             where entity_id = ${ENTITY} and segment = ${SEGMENT} and archived_at is null`;
    let key = 0;
    for (const [nextAction, id] of Object.entries(OUTCOMES)) {
      key += 1;
      await m`insert into call_dispositions (id, entity_id, segment, key, code, label, next_action, position)
               values (${id}, ${ENTITY}, ${SEGMENT}, ${key}, ${`effect_${nextAction}`},
                       ${`Effect ${nextAction}`}, ${nextAction}, ${key})`;
    }
  });
});

afterAll(async () => {
  await asMigrator(
    (m) => m`update call_dispositions set archived_at = now()
              where entity_id = ${ENTITY} and segment = ${SEGMENT} and archived_at is null`,
  );
  await closeDb();
});

describe('what an outcome does, as the calling screen says it and as the command does it', () => {
  it('says when each unanswered call is tried again, and that the last goes to Follow up later', async () => {
    const lead = await newLead();
    // The third attempt is made a day late, which moves no rule: it is still the last.
    for (const [at, last] of [
      ['2030-03-05T10:00:00', false],
      ['2030-03-06T11:00:00', false],
      ['2030-03-09T18:00:00', true],
    ] as const) {
      const now = ist(at);
      const said = (await effects(lead, now)).retry;
      const done = await press(lead, 'retry', now);
      expect(said).toEqual({
        kind: last ? 'follow_up_later' : 'calls_again',
        at: done.nextCall?.dueAt,
      });
      expect(done).toMatchObject({
        attemptsUsedUp: last,
        leadState: last ? 'nurture' : 'open',
        nextCall: { kind: last ? 'nurture' : 'callback' },
      });
    }
  });

  it('counts a retry made after its day from the day it is made', async () => {
    const lead = await newLead();
    await press(lead, 'retry', ist('2030-03-05T10:00:00'));
    const late = ist('2030-03-20T10:00:00');
    const said = (await effects(lead, late)).retry;
    const done = await press(lead, 'retry', late);
    expect(said).toEqual({ kind: 'calls_again', at: done.nextCall?.dueAt });
  });

  it('keeps a lead of Follow up later there on no answer, until its last call', async () => {
    const lead = await newLead();
    await run(
      nurtureOpportunity,
      { ...lead, reasonCode: 'waiting_for_funds' },
      ist('2030-03-05T10:00:00'),
    );
    for (const at of ['2030-03-12T10:00:00', '2030-04-04T10:00:00', '2030-06-03T10:00:00']) {
      const now = ist(at);
      const said = await effects(lead, now);
      expect(said.nurture).toEqual(said.retry);
      const done = await press(lead, 'retry', now);
      expect(done).toMatchObject({ leadState: 'nurture', attemptsUsedUp: false });
      expect(said.retry).toEqual({
        kind: 'keeps_follow_up',
        at: await nextNurtureCall(lead, now),
      });
    }
    // The day 90 call was the last one set.
    expect((await effects(lead, ist('2030-06-03T11:00:00'))).retry).toEqual({
      kind: 'keeps_follow_up',
      at: null,
    });
  });

  it('asks a reason before Follow up later, and says when its first call comes', async () => {
    const lead = await newLead();
    const now = ist('2030-03-05T10:00:00');
    const said = (await effects(lead, now)).nurture;
    const refused = press(lead, 'nurture', now);
    await expect(refused).rejects.toMatchObject({ details: { reason: 'nurture_reason_missing' } });
    const done = await press(lead, 'nurture', now, { nurtureReason: 'waiting_for_funds' });
    expect(said).toEqual({ kind: 'asks_follow_up_reason', at: done.nextCall?.dueAt });
  });

  it('asks the time of a call back', async () => {
    const lead = await newLead();
    const now = ist('2030-03-05T10:00:00');
    expect((await effects(lead, now)).callback).toEqual({ kind: 'asks_time' });
    await expect(press(lead, 'callback', now)).rejects.toMatchObject({
      details: { reason: 'callback_time_missing' },
    });
  });

  it.each(['not_interested', 'wrong_number'])(
    'closes the lead on %s, with a reason',
    async (no) => {
      const lead = await newLead();
      const now = ist('2030-03-05T10:00:00');
      expect((await effects(lead, now))[no]).toEqual({ kind: 'closes' });
      await expect(press(lead, no, now)).rejects.toMatchObject({
        details: { reason: 'lost_reason_missing' },
      });
      expect(await press(lead, no, now, { lostReason: 'not_interested' })).toMatchObject({
        leadState: 'lost',
      });
    },
  );

  it.each([
    [1, 'open', 'qualifies'],
    [2, 'open', 'qualifies'],
    [3, 'open', 'stays_qualified'],
    [4, 'open', 'stays_qualified'],
    // Opened again at the first stage, wherever it stood when it was put aside.
    [4, 'nurture', 'qualifies'],
  ] as const)('a qualified outcome at stage %i of a lead in %s: %s', async (stage, state, kind) => {
    const lead = await newLead(stage);
    const now = ist('2030-03-05T10:00:00');
    if (state === 'nurture') {
      await run(nurtureOpportunity, { ...lead, reasonCode: 'waiting_for_funds' }, now);
    }
    const pressed = ist('2030-03-05T10:30:00');
    expect((await effects(lead, pressed)).qualified).toEqual({ kind });
    const done = await press(lead, 'qualified', pressed);
    expect(done).toMatchObject({
      leadState: 'open',
      stageId: stageId(3, kind === 'qualifies' ? 3 : stage),
    });
  });
});
