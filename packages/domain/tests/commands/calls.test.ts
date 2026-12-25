import { newId, type LogCallResultDto, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  principalFor,
  testPhone,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { logCall } from '../../src/commands/calls/log-call';
import { assignOpportunity } from '../../src/commands/crm/assign-opportunity';
import { createLead } from '../../src/commands/crm/create-lead';
import { loseOpportunity } from '../../src/commands/crm/lose-opportunity';
import { nurtureOpportunity } from '../../src/commands/crm/nurture-opportunity';
import { reopenOpportunity } from '../../src/commands/crm/reopen-opportunity';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { loadCallLead } from '../../src/queries/calls/call-queue';

// calls.log (docs/03-roadmap-appendix/phase1.md §7.2, PRD TEL-01): a person logs a call they made by hand, and
// the outcome's next step runs: a callback, the retry rule (three attempts on day 1, 2 and 3, the
// owner's default for CALL-3), nurture with its calls on day 7, 30 and 90 (CALL-5), the move to
// Qualified, or the lead lost. The suite works in company 4 with an outcome list of its own for
// farmer pumps, so every next step has a key and no other suite's list changes what it reads.

const ENTITY = 4;
/** An instant given as IST wall-clock time. */
const ist = (local: string): Date => new Date(`${local}+05:30`);
/** Mid-morning on a Monday: inside calling hours. */
const MONDAY = ist('2030-03-04T11:00:00');

const OUTCOMES = {
  callback: newId(),
  retry: newId(),
  qualified: newId(),
  not_interested: newId(),
  wrong_number: newId(),
  nurture: newId(),
} as const;

let teamId: string;
let caller: Principal;
let colleague: Principal;
let teamLead: Principal;

beforeAll(async () => {
  await asMigrator(async (m) => {
    await m`update call_dispositions set archived_at = now()
             where entity_id = ${ENTITY} and segment = 'farmer_pumps' and archived_at is null`;
    let key = 1;
    for (const [nextAction, id] of Object.entries(OUTCOMES)) {
      await m`insert into call_dispositions (id, entity_id, segment, key, code, label, next_action, position)
               values (${id}, ${ENTITY}, 'farmer_pumps', ${key}, ${`suite_${nextAction}`},
                       ${`Suite ${nextAction}`}, ${nextAction}, ${key})`;
      key += 1;
    }
  });
  teamId = await createTestTeam(ENTITY, 'calls team');
  const callerUser = await createTestUser([
    { entityId: ENTITY, roleKey: 'tele_caller_cc', teamId },
  ]);
  caller = await createTestPrincipal('tele_caller_cc', [ENTITY], { id: callerUser.id, teamId });
  const colleagueUser = await createTestUser([
    { entityId: ENTITY, roleKey: 'tele_caller_cc', teamId },
  ]);
  colleague = await createTestPrincipal('tele_caller_cc', [ENTITY], {
    id: colleagueUser.id,
    teamId,
  });
  const leadUser = await createTestUser([{ entityId: ENTITY, roleKey: 'sales_team_lead', teamId }]);
  teamLead = await createTestPrincipal('sales_team_lead', [ENTITY], { id: leadUser.id, teamId });
});

afterAll(async () => {
  await asMigrator(
    (m) => m`update call_dispositions set archived_at = now()
              where id = any(${Object.values(OUTCOMES)}::uuid[]) and archived_at is null`,
  );
  await closeDb();
});

function run(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
  now: Date = MONDAY,
): Promise<unknown> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox, now }, input),
  );
}

const phone = (): string => testPhone();

async function leadOf(owner: Principal): Promise<string> {
  const lead = (await run(
    owner,
    createLead,
    {
      entityId: ENTITY,
      pipelineKey: 'farmer_pumps',
      contact: { name: 'Calls customer', phone: phone() },
      account: { type: 'farm' },
      site: { type: 'borewell', village: 'Phulera', pin: '303338' },
    },
    new Date(),
  )) as { id: string };
  return lead.id;
}

function log(
  who: Principal,
  opportunityId: string,
  outcome: keyof typeof OUTCOMES,
  extra: object = {},
  now: Date = MONDAY,
): Promise<LogCallResultDto> {
  return run(
    who,
    logCall,
    { entityId: ENTITY, opportunityId, dispositionId: OUTCOMES[outcome], ...extra },
    now,
  ) as Promise<LogCallResultDto>;
}

interface TaskRow {
  kind: string;
  state: string;
  due_at: Date;
  assignee_id: string;
}

function tasksOf(opportunityId: string): Promise<TaskRow[]> {
  return asMigrator(
    (m) => m<TaskRow[]>`select kind, state, due_at, assignee_id from tasks
                         where opportunity_id = ${opportunityId} order by due_at, id`,
  );
}

async function leadState(opportunityId: string): Promise<{ state: string; stage: string }> {
  const [row] = await asMigrator(
    (m) => m<{ state: string; stage: string }[]>`
      select o.state, ps.key as stage from opportunities o
        join pipeline_stages ps on ps.id = o.stage_id where o.id = ${opportunityId}`,
  );
  if (!row) throw new Error('lead missing');
  return row;
}

const reason = (r: string) => ({ details: { reason: r } });

describe('calls.log: who may log a call', () => {
  it('is refused to a role that does not log calls', async () => {
    const lead = await leadOf(caller);
    const accounts = await createTestPrincipal('accounts', [ENTITY]);
    await expect(log(accounts, lead, 'retry')).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('is refused to an agent, whatever it holds', async () => {
    const lead = await leadOf(caller);
    const agent = principalFor('agent:copilot', [ENTITY], {
      permissions: [
        { key: 'crm.lead.read', scope: 'entity' },
        { key: 'crm.lead.write', scope: 'entity' },
        { key: 'calls.log', scope: 'entity' },
      ],
    });
    await expect(log(agent, lead, 'retry')).rejects.toMatchObject(reason('people_only'));
  });

  it('is refused for another company, and for a lead of another company', async () => {
    const lead = await leadOf(caller);
    await expect(
      run(caller, logCall, { entityId: 1, opportunityId: lead, dispositionId: OUTCOMES.retry }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    const everywhere = await createTestPrincipal('general_manager', [1, ENTITY]);
    await expect(
      run(everywhere, logCall, {
        entityId: 1,
        opportunityId: lead,
        dispositionId: OUTCOMES.retry,
      }),
    ).rejects.toMatchObject(reason('lead_missing'));
  });

  it('is refused on a colleague’s lead the caller cannot see', async () => {
    const lead = await leadOf(colleague);
    await expect(log(caller, lead, 'retry')).rejects.toMatchObject(reason('lead_missing'));
  });

  it('a team lead logs a call on a lead of the team, and the next call is the owner’s', async () => {
    const lead = await leadOf(caller);
    const result = await log(teamLead, lead, 'retry');
    expect(result.call.callerId).toBe(teamLead.id);
    const [retry] = (await tasksOf(lead)).filter((t) => t.state === 'open');
    expect(retry).toMatchObject({ kind: 'callback', assignee_id: caller.id });
  });
});

describe('calls.log: what every call records', () => {
  it('writes the call, its timeline row and its audit row', async () => {
    const lead = await leadOf(caller);
    const result = await log(caller, lead, 'retry', { durationSeconds: 42 });
    expect(result.call).toMatchObject({
      opportunityId: lead,
      callerId: caller.id,
      direction: 'outbound',
      numberSeries: 'manual',
      dispositionId: OUTCOMES.retry,
      attemptNo: 1,
      durationS: 42,
      startedAt: new Date(MONDAY.getTime() - 42_000).toISOString(),
    });
    const [activity] = await asMigrator(
      (m) => m<{ payload_json: Record<string, unknown> }[]>`
        select payload_json from activities where opportunity_id = ${lead} and type = 'call_logged'`,
    );
    expect(activity?.payload_json).toMatchObject({
      callId: result.call.id,
      code: 'suite_retry',
      nextAction: 'retry',
      attemptNo: 1,
    });
    const [row] = await asMigrator(
      (m) => m<{ after_json: Record<string, unknown> }[]>`
        select after_json from audit_logs where aggregate_id = ${result.call.id} and command = 'calls.call.log'`,
    );
    expect(row?.after_json).toMatchObject({
      callOutcome: 'suite_retry',
      nextAction: 'retry',
      attemptNo: 1,
      durationSeconds: 42,
    });
  });

  it('is refused outside calling hours, before 9 AM and from 9 PM', async () => {
    const lead = await leadOf(caller);
    for (const at of [ist('2030-03-04T08:59:00'), ist('2030-03-04T21:00:00')]) {
      await expect(log(caller, lead, 'retry', {}, at)).rejects.toMatchObject(
        reason('outside_calling_hours'),
      );
    }
  });

  it("checks calling hours on the call's start, with a short grace after 9 PM (DOM-6)", async () => {
    // Started at 20:58 (five minutes before it is logged at 21:03): in hours, and kept as its start.
    const late = await log(
      caller,
      await leadOf(caller),
      'retry',
      { durationSeconds: 300 },
      ist('2030-03-04T21:03:00'),
    );
    expect(late.call.startedAt).toBe(ist('2030-03-04T20:58:00').toISOString());
    // The same call logged at 21:15 still counts; one second later the grace is over.
    await expect(
      log(
        caller,
        await leadOf(caller),
        'retry',
        { durationSeconds: 1020 },
        ist('2030-03-04T21:15:00'),
      ),
    ).resolves.toMatchObject({ call: { startedAt: ist('2030-03-04T20:58:00').toISOString() } });
    await expect(
      log(
        caller,
        await leadOf(caller),
        'retry',
        { durationSeconds: 1021 },
        ist('2030-03-04T21:15:01'),
      ),
    ).rejects.toMatchObject(reason('call_logged_too_late'));
    // Logged at 09:05 after 15 minutes, it started at 08:50, before calling hours: refused.
    await expect(
      log(
        caller,
        await leadOf(caller),
        'retry',
        { durationSeconds: 900 },
        ist('2030-03-04T09:05:00'),
      ),
    ).rejects.toMatchObject(reason('outside_calling_hours'));
  });

  it('checks hours on the real start the screen gives, so a short call from 20:58 logs at 21:01 (DOM-6)', async () => {
    const started = ist('2030-03-04T20:58:00');
    for (const extra of [{}, { durationSeconds: 30 }]) {
      const logged = await log(
        caller,
        await leadOf(caller),
        'retry',
        { startedAt: started.toISOString(), ...extra },
        ist('2030-03-04T21:01:00'),
      );
      expect(logged.call.startedAt).toBe(started.toISOString());
    }
    // The same call logged after the grace, or a start from 21:00, is refused.
    await expect(
      log(
        caller,
        await leadOf(caller),
        'retry',
        { startedAt: started.toISOString() },
        ist('2030-03-04T21:15:01'),
      ),
    ).rejects.toMatchObject(reason('call_logged_too_late'));
    await expect(
      log(
        caller,
        await leadOf(caller),
        'retry',
        { startedAt: ist('2030-03-04T21:00:00').toISOString() },
        ist('2030-03-04T21:01:00'),
      ),
    ).rejects.toMatchObject(reason('outside_calling_hours'));
    // A given start never runs past now less the call's length: it is clamped, not refused, so
    // a device clock running fast changes nothing and a retry with the same start is taken.
    for (const attempt of [1, 2]) {
      const clamped = await log(
        caller,
        await leadOf(caller),
        'retry',
        { startedAt: ist('2030-03-04T20:58:00').toISOString(), durationSeconds: 600 },
        ist('2030-03-04T21:01:00'),
      );
      expect([attempt, clamped.call.startedAt]).toEqual([
        attempt,
        ist('2030-03-04T20:51:00').toISOString(),
      ]);
    }
    const ahead = await log(
      caller,
      await leadOf(caller),
      'retry',
      { startedAt: ist('2030-03-04T10:05:00').toISOString() },
      ist('2030-03-04T10:00:00'),
    );
    expect(ahead.call.startedAt).toBe(ist('2030-03-04T10:00:00').toISOString());
    // Logged at 08:59 with a start of 09:00:30 from a fast clock: the call started before 9 AM.
    await expect(
      log(
        caller,
        await leadOf(caller),
        'retry',
        { startedAt: ist('2030-03-04T09:00:30').toISOString() },
        ist('2030-03-04T08:59:00'),
      ),
    ).rejects.toMatchObject(reason('outside_calling_hours'));
    // A start far older than any call is not this call's.
    await expect(
      log(
        caller,
        await leadOf(caller),
        'retry',
        { startedAt: ist('2030-03-04T09:00:00').toISOString(), durationSeconds: 60 },
        ist('2030-03-04T15:00:00'),
      ),
    ).rejects.toMatchObject(reason('call_start_invalid'));
  });

  it('takes a Lead Converter’s 20:58 call, logged on the Converting workspace at 21:01 (DOM-6)', async () => {
    const converter = await createTestPrincipal('tele_caller_lc', [ENTITY], { teamId });
    const logged = await log(
      converter,
      await leadOf(converter),
      'retry',
      { startedAt: ist('2030-03-04T20:58:00').toISOString() },
      ist('2030-03-04T21:01:00'),
    );
    expect(logged.call).toMatchObject({
      callerId: converter.id,
      startedAt: ist('2030-03-04T20:58:00').toISOString(),
    });
  });

  it('is refused for a customer who withdrew consent to calls, until a new consent', async () => {
    const lead = await leadOf(caller);
    const [contact] = await asMigrator(
      (m) => m<{ id: string }[]>`
        select ac.contact_id as id from opportunities o
          join account_contacts ac on ac.account_id = o.account_id where o.id = ${lead}`,
    );
    if (!contact) throw new Error('contact missing');
    await asMigrator(
      (m) => m`insert into consents (id, contact_id, channel, purpose, source, text_version,
                                     given_at, withdrawn_at, created_by)
               values (${newId()}, ${contact.id}, 'call', 'service', 'verbal', 'v1',
                       now() - interval '2 days', now() - interval '1 day', ${caller.id})`,
    );
    await expect(log(caller, lead, 'retry')).rejects.toMatchObject(
      reason('call_consent_withdrawn'),
    );
    await asMigrator(
      (m) => m`insert into consents (id, contact_id, channel, purpose, source, text_version,
                                     given_at, created_by)
               values (${newId()}, ${contact.id}, 'call', 'service', 'verbal', 'v1', now(),
                       ${caller.id})`,
    );
    await expect(log(caller, lead, 'retry')).resolves.toMatchObject({ nextAction: 'retry' });
  });

  it('refuses an outcome that is not on the lead’s list', async () => {
    const lead = await leadOf(caller);
    const [group] = await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from call_dispositions
         where entity_id is null and segment is null and archived_at is null limit 1`,
    );
    await expect(
      run(caller, logCall, { entityId: ENTITY, opportunityId: lead, dispositionId: group?.id }),
    ).rejects.toMatchObject(reason('disposition_not_offered'));
  });

  it('refuses a closed lead', async () => {
    const lead = await leadOf(caller);
    await log(caller, lead, 'not_interested', { lostReason: 'not_interested' });
    await expect(log(caller, lead, 'retry')).rejects.toMatchObject(reason('call_lead_closed'));
  });
});

describe('calls.log: a callback', () => {
  it('sets a callback at the time the caller picks', async () => {
    const lead = await leadOf(caller);
    const at = ist('2030-03-05T16:30:00');
    const result = await log(caller, lead, 'callback', { callbackAt: at.toISOString() });
    expect(result.nextCall).toEqual({ kind: 'callback', dueAt: at.toISOString() });
    expect(await tasksOf(lead)).toEqual([
      expect.objectContaining({ kind: 'callback', state: 'open', due_at: at }),
    ]);
  });

  it('goes with the lead at its time, and at night to the next calling hours', async () => {
    const at = ist('2030-03-05T16:30:00');
    for (const [given, due] of [
      [ist('2030-03-05T10:00:00'), at],
      // It fell due and nobody called: given out at half past ten, it waits for the morning.
      [ist('2030-03-05T22:30:00'), ist('2030-03-06T09:00:00')],
    ] as const) {
      const lead = await leadOf(caller);
      await log(caller, lead, 'callback', { callbackAt: at.toISOString() });
      await run(
        teamLead,
        assignOpportunity,
        { entityId: ENTITY, opportunityId: lead, ownerId: colleague.id },
        given,
      );
      const open = (await tasksOf(lead)).filter((task) => task.state === 'open');
      expect(open).toEqual([
        expect.objectContaining({ kind: 'callback', assignee_id: colleague.id, due_at: due }),
      ]);
    }
  });

  it('needs a time in the future, inside calling hours and within 90 days', async () => {
    const lead = await leadOf(caller);
    const cases = [
      [undefined, 'callback_time_missing'],
      [ist('2030-03-04T10:00:00'), 'callback_in_past'],
      [ist('2030-03-05T22:00:00'), 'callback_outside_calling_hours'],
      [ist('2030-07-01T10:00:00'), 'callback_too_far'],
    ] as const;
    for (const [at, why] of cases) {
      await expect(
        log(caller, lead, 'callback', at === undefined ? {} : { callbackAt: at.toISOString() }),
      ).rejects.toMatchObject(reason(why));
    }
    expect(await tasksOf(lead)).toEqual([]);
  });

  it('a later call settles the callback: done when due, cancelled when not', async () => {
    const lead = await leadOf(caller);
    await log(caller, lead, 'callback', {
      callbackAt: ist('2030-03-04T15:00:00').toISOString(),
    });
    // Called again at 16:00 the same day, after the callback fell due.
    await log(
      caller,
      lead,
      'callback',
      { callbackAt: ist('2030-03-06T10:00:00').toISOString() },
      ist('2030-03-04T16:00:00'),
    );
    // Called again before that one falls due.
    await log(caller, lead, 'retry', {}, ist('2030-03-05T10:00:00'));
    const states = (await tasksOf(lead)).map((t) => [t.due_at.toISOString(), t.state]);
    expect(states).toEqual([
      [ist('2030-03-04T15:00:00').toISOString(), 'done'],
      [ist('2030-03-06T09:00:00').toISOString(), 'open'],
      [ist('2030-03-06T10:00:00').toISOString(), 'cancelled'],
    ]);
  });
});

describe('calls.log: the retry rule and nurture (owner’s defaults of 05-10-2026)', () => {
  it('three unanswered attempts on day 1, 2 and 3, then nurture with calls on day 7, 30 and 90', async () => {
    const lead = await leadOf(caller);
    const first = await log(caller, lead, 'retry');
    expect(first).toMatchObject({
      leadState: 'open',
      attemptsUsedUp: false,
      call: { attemptNo: 1 },
      nextCall: { kind: 'callback', dueAt: ist('2030-03-05T09:00:00').toISOString() },
    });

    const second = await log(caller, lead, 'retry', {}, ist('2030-03-05T09:20:00'));
    expect(second).toMatchObject({
      call: { attemptNo: 2 },
      nextCall: { kind: 'callback', dueAt: ist('2030-03-06T09:00:00').toISOString() },
    });

    const third = await log(caller, lead, 'retry', {}, ist('2030-03-06T12:00:00'));
    expect(third).toMatchObject({
      call: { attemptNo: 3 },
      leadState: 'nurture',
      attemptsUsedUp: true,
      nextCall: { kind: 'nurture', dueAt: ist('2030-03-13T09:00:00').toISOString() },
    });
    expect((await leadState(lead)).state).toBe('nurture');
    const tasks = await tasksOf(lead);
    expect(tasks.map((t) => [t.kind, t.state, t.due_at.toISOString()])).toEqual([
      ['callback', 'done', ist('2030-03-05T09:00:00').toISOString()],
      ['callback', 'done', ist('2030-03-06T09:00:00').toISOString()],
      ['nurture', 'open', ist('2030-03-13T09:00:00').toISOString()],
      ['nurture', 'open', ist('2030-04-05T09:00:00').toISOString()],
      ['nurture', 'open', ist('2030-06-04T09:00:00').toISOString()],
    ]);
    const [nurtured] = await asMigrator(
      (m) => m<{ after_json: Record<string, unknown> }[]>`
        select after_json from audit_logs
         where aggregate_id = ${lead} and command = 'crm.opportunity.nurture'`,
    );
    expect(nurtured?.after_json).toMatchObject({ nurtureReason: 'not_reachable' });
  });

  it('an answered call starts the count again', async () => {
    const lead = await leadOf(caller);
    await log(caller, lead, 'retry');
    await log(caller, lead, 'callback', { callbackAt: ist('2030-03-05T11:00:00').toISOString() });
    const again = await log(caller, lead, 'retry', {}, ist('2030-03-05T11:05:00'));
    expect(again.call.attemptNo).toBe(1);
  });

  it('a nurture call that is not answered keeps the lead in nurture with its later calls', async () => {
    const lead = await leadOf(caller);
    await run(caller, nurtureOpportunity, {
      entityId: ENTITY,
      opportunityId: lead,
      reasonCode: 'waiting_for_funds',
    });
    // Day 7's call, made on day 7.
    const result = await log(caller, lead, 'retry', {}, ist('2030-03-11T10:00:00'));
    expect(result).toMatchObject({ leadState: 'nurture', nextCall: null, attemptsUsedUp: false });
    expect((await tasksOf(lead)).map((t) => t.state)).toEqual(['done', 'open', 'open']);
  });

  it('a nurture call that is answered opens the lead again for its callback', async () => {
    const lead = await leadOf(caller);
    await run(caller, nurtureOpportunity, {
      entityId: ENTITY,
      opportunityId: lead,
      reasonCode: 'waiting_for_season',
    });
    const at = ist('2030-03-12T10:00:00');
    const result = await log(
      caller,
      lead,
      'callback',
      { callbackAt: ist('2030-03-13T10:00:00').toISOString() },
      at,
    );
    expect(result.leadState).toBe('open');
    expect((await leadState(lead)).stage).toBe('new');
    expect((await tasksOf(lead)).map((t) => [t.kind, t.state])).toEqual([
      ['nurture', 'done'],
      ['callback', 'open'],
      ['nurture', 'cancelled'],
      ['nurture', 'cancelled'],
    ]);
  });

  it('an outcome that parks the lead needs its reason and sets the nurture calls', async () => {
    const lead = await leadOf(caller);
    await expect(log(caller, lead, 'nurture')).rejects.toMatchObject(
      reason('nurture_reason_missing'),
    );
    const result = await log(caller, lead, 'nurture', { nurtureReason: 'not_ready_yet' });
    expect(result).toMatchObject({ leadState: 'nurture', nextCall: { kind: 'nurture' } });
    expect((await tasksOf(lead)).filter((t) => t.kind === 'nurture')).toHaveLength(3);
  });
});

describe('calls.log: qualified and lost', () => {
  it('a qualified lead moves to Qualified, which asks for the handover', async () => {
    const lead = await leadOf(caller);
    const result = await log(caller, lead, 'qualified');
    expect(result.leadState).toBe('open');
    expect((await leadState(lead)).stage).toBe('qualified');
    const [moved] = await asMigrator(
      (m) => m<{ after_json: Record<string, unknown> }[]>`
        select after_json from audit_logs
         where aggregate_id = ${lead} and command = 'crm.opportunity.stage.move'`,
    );
    expect(moved?.after_json).toMatchObject({ handover: true });
  });

  it('a lost lead needs its reason and keeps it', async () => {
    const lead = await leadOf(caller);
    await expect(log(caller, lead, 'wrong_number')).rejects.toMatchObject(
      reason('lost_reason_missing'),
    );
    const result = await log(caller, lead, 'wrong_number', { lostReason: 'not_reachable' });
    expect(result.leadState).toBe('lost');
    expect((await leadState(lead)).stage).toBe('lost');
    const [lost] = await asMigrator(
      (m) => m<{ after_json: Record<string, unknown> }[]>`
        select after_json from audit_logs
         where aggregate_id = ${lead} and command = 'crm.opportunity.lose'`,
    );
    expect(lost?.after_json).toMatchObject({ lostReason: 'not_reachable' });
  });
});

describe('calls.log and the board: a lead that leaves nurture (review of 06-10-2026)', () => {
  const board = (command: AnyCommand, opportunityId: string, now: Date, extra: object = {}) =>
    run(caller, command, { entityId: ENTITY, opportunityId, ...extra }, now);
  const nurture = (opportunityId: string, now: Date) =>
    board(nurtureOpportunity, opportunityId, now, { reasonCode: 'waiting_for_funds' });
  const openOf = async (opportunityId: string, kind: string) =>
    (await tasksOf(opportunityId)).filter((t) => t.kind === kind && t.state === 'open');

  it('A: a lead reopened on the board keeps no nurture calls', async () => {
    const lead = await leadOf(caller);
    await nurture(lead, ist('2030-03-04T10:00:00'));
    expect(await openOf(lead, 'nurture')).toHaveLength(3);
    await board(reopenOpportunity, lead, ist('2030-03-04T11:00:00'));
    expect(await openOf(lead, 'nurture')).toEqual([]);
    const [cancelled] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from audit_logs a join tasks t on t.id::text = a.aggregate_id
         where t.opportunity_id = ${lead} and a.command = 'crm.task.cancel'`,
    );
    expect(cancelled?.n).toBe(3);
  });

  it('B: a nurtured lead lost on the board keeps no nurture calls, and a lost lead no callback', async () => {
    const nurtured = await leadOf(caller);
    await nurture(nurtured, ist('2030-03-04T10:00:00'));
    await board(loseOpportunity, nurtured, ist('2030-03-04T11:00:00'), {
      reasonCode: 'not_interested',
    });
    expect(await openOf(nurtured, 'nurture')).toEqual([]);

    const called = await leadOf(caller);
    await log(caller, called, 'callback', {
      callbackAt: ist('2030-03-05T16:00:00').toISOString(),
    });
    await board(loseOpportunity, called, ist('2030-03-04T12:00:00'), {
      reasonCode: 'not_interested',
    });
    expect(await openOf(called, 'callback')).toEqual([]);
  });

  it('C: nurtured, reopened and nurtured again, a lead has one set of nurture calls', async () => {
    const lead = await leadOf(caller);
    await nurture(lead, ist('2030-03-04T10:00:00'));
    await board(reopenOpportunity, lead, ist('2030-03-04T11:00:00'));
    await nurture(lead, ist('2030-03-04T12:00:00'));
    const open = await openOf(lead, 'nurture');
    expect(open.map((t) => t.due_at.toISOString())).toEqual([
      ist('2030-03-11T09:00:00').toISOString(),
      ist('2030-04-03T09:00:00').toISOString(),
      ist('2030-06-02T09:00:00').toISOString(),
    ]);
  });

  it('D: a lead reopened after its three tries starts again at the first attempt', async () => {
    const lead = await leadOf(caller);
    await log(caller, lead, 'retry');
    await log(caller, lead, 'retry', {}, ist('2030-03-05T10:00:00'));
    const third = await log(caller, lead, 'retry', {}, ist('2030-03-06T10:00:00'));
    expect(third).toMatchObject({ leadState: 'nurture', attemptsUsedUp: true });
    // The customer rings back on day 15 and the lead is reopened on the board.
    await board(reopenOpportunity, lead, ist('2030-03-18T10:00:00'));
    const shown = await asPrincipal(caller, (context) =>
      loadCallLead(context, { entityId: ENTITY, opportunityId: lead }),
    );
    expect(shown.attempts).toBe(0);
    const again = await log(caller, lead, 'retry', {}, ist('2030-03-18T11:00:00'));
    expect(again).toMatchObject({
      call: { attemptNo: 1 },
      leadState: 'open',
      attemptsUsedUp: false,
      nextCall: { kind: 'callback', dueAt: ist('2030-03-19T09:00:00').toISOString() },
    });
  });

  it('D: an unanswered nurture call counts from the start of nurture, not on from the three tries', async () => {
    const lead = await leadOf(caller);
    await log(caller, lead, 'retry');
    await log(caller, lead, 'retry', {}, ist('2030-03-05T10:00:00'));
    await log(caller, lead, 'retry', {}, ist('2030-03-06T10:00:00'));
    // Day 7's nurture call, not answered.
    const nurtureCall = await log(caller, lead, 'retry', {}, ist('2030-03-13T10:00:00'));
    expect(nurtureCall).toMatchObject({ call: { attemptNo: 1 }, leadState: 'nurture' });
    const shown = await asPrincipal(caller, (context) =>
      loadCallLead(context, { entityId: ENTITY, opportunityId: lead }),
    );
    expect(shown).toMatchObject({ attempts: 1, maxAttempts: 3 });
  });
});

describe('calls.log: a qualified outcome on a lead past Qualified (review of 06-10-2026)', () => {
  it('F: a lead at Quoted stays there, with no second handover', async () => {
    const lead = await leadOf(caller);
    await asMigrator(
      (m) => m`update opportunities o set stage_id = ps.id
                 from pipeline_stages ps
                where ps.pipeline_id = o.pipeline_id and ps.key = 'quoted' and o.id = ${lead}`,
    );
    const result = await log(caller, lead, 'qualified');
    expect(result.leadState).toBe('open');
    expect((await leadState(lead)).stage).toBe('quoted');
    const moves = await asMigrator(
      (m) => m`select 1 from audit_logs
                where aggregate_id = ${lead} and command = 'crm.opportunity.stage.move'`,
    );
    expect(moves).toHaveLength(0);
  });
});
