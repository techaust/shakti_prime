import {
  newId,
  VOICE_COMMAND_ACTION_TYPES,
  type PermissionKey,
  type Principal,
  type VoiceCommandSpoken,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestUser,
  principalFor,
  testPhone,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AGENT_DEFAULTS } from '../../src/ai/agent-defaults';
import { voiceSessionPrincipal } from '../../src/auth/voice-principal';
import { executeCommand } from '../../src/command/execute';
import { createLead } from '../../src/commands/crm/create-lead';
import { VOICE_COMMAND_TYPES, voiceCommandTypesFor } from '../../src/commands/voice/command-types';
import {
  confirmVoiceCommand,
  discardVoiceCommand,
  proposeVoiceCommand,
} from '../../src/commands/voice/commands';
import { startVoiceSession } from '../../src/commands/voice/sessions';
import { listVoiceCommandLinks } from '../../src/queries/voice/command-links';
import { listVoiceCommands } from '../../src/queries/voice/commands';

// VC1 Voice Command mode (docs/03-roadmap-appendix/phase6.md §5, SECURITY §3.4, the run file
// docs/runs/phase6/vc1-voice-command.md): a spoken request is filed by the person's own Command
// session as proposals, under the speaker's own grants and policies, and nothing runs until the
// person confirms one at the screen, when the action type's command runs as them. Every name here
// carries a tag of its own, so the lead search and the name match find only this run's rows.

afterAll(closeDb);

/** A tag of 24 random characters, which never resembles another in spelling. */
const newTag = () => `t${testTag(24)}`;

/** A day in India, `days` from now: `YYYY-MM-DD`. */
function dayInIndia(days: number): string {
  return new Date(Date.now() + days * 86_400_000 + 330 * 60_000).toISOString().slice(0, 10);
}
const TOMORROW = dayInIndia(1);

interface Person {
  principal: Principal;
  name: string;
}

/** A person of the staff with a sign-in, a role in company 1 (and 2), and a tagged name. */
async function person(
  roleKey: 'executive' | 'general_manager' | 'tele_caller_cc',
  name: string,
  entityIds: readonly number[] = [1],
): Promise<Person> {
  const user = await createTestUser(
    entityIds.map((entityId) => ({ entityId, roleKey })),
    { name },
  );
  return { principal: principalFor(roleKey, entityIds, { id: user.id }), name };
}

/** A lead in `entityId` whose customer is `name`, owned by `owner`. */
async function lead(owner: Principal, entityId: number, name: string): Promise<string> {
  const made = await executeCommand(owner, { entityIds: [entityId] }, createLead, {
    entityId,
    pipelineKey: 'farmer_pumps',
    contact: { name, phone: testPhone() },
    account: { type: 'farm' },
    site: { type: 'borewell', village: `Gaon ${name}`, pin: '422001' },
  });
  return made.id;
}

/** Opens a Command session for `who` and answers its voice principal. */
async function commandSession(who: Principal, entityIds: readonly number[] = who.entityIds) {
  const grant = await executeCommand(who, { entityIds }, startVoiceSession, {
    mode: 'command',
    consentRecording: false,
  });
  const voice = voiceSessionPrincipal(who, grant.sessionId, grant.entity_ids);
  if (voice === undefined) throw new Error('no voice principal');
  return { grant, voice };
}

const propose = (voice: Principal, spoken: VoiceCommandSpoken, requestId?: string) =>
  executeCommand(
    voice,
    { entityIds: voice.entityIds, ...(requestId === undefined ? {} : { requestId }) },
    proposeVoiceCommand,
    spoken,
  );

const callback = (
  leadText: string,
  personText = 'self',
  date = TOMORROW,
): Extract<VoiceCommandSpoken, { actionType: 'crm.task.create' }> => ({
  actionType: 'crm.task.create',
  lead: leadText,
  person: personText,
  kind: 'callback',
  date,
  time: '10:00',
});

interface CommandRow {
  id: string;
  state: string;
  group_id: string;
  entity_id: number;
  input_json: Record<string, unknown>;
  result_id: string | null;
}

function groupRows(groupId: string | undefined): Promise<CommandRow[]> {
  return asMigrator(
    (m) => m<CommandRow[]>`
      select id, state, group_id, entity_id, input_json, result_id
        from voice_commands where group_id = ${groupId ?? newId()} order by id`,
  );
}

async function tasksOn(
  leadId: string,
): Promise<{ id: string; assignee_id: string; kind: string }[]> {
  return asMigrator(
    (m) => m<{ id: string; assignee_id: string; kind: string }[]>`
      select id, assignee_id, kind from tasks where opportunity_id = ${leadId}`,
  );
}

async function ownerOf(leadId: string): Promise<string | undefined> {
  const [row] = await asMigrator(
    (m) => m<{ owner_id: string }[]>`select owner_id from opportunities where id = ${leadId}`,
  );
  return row?.owner_id;
}

async function eventsAbout(leadId: string): Promise<number> {
  const [row] = await asMigrator(
    (m) => m<{ n: number }[]>`
      select count(*)::int as n from outbox_events
       where aggregate_id = ${leadId} or payload_json ->> 'opportunityId' = ${leadId}`,
  );
  return row?.n ?? 0;
}

interface AuditRow {
  command: string;
  outcome: string;
  actor_principal_id: string;
  actor_kind: string;
  on_behalf_of_user_id: string | null;
  input_json: unknown;
  after_json: unknown;
}

function auditRows(requestId: string): Promise<AuditRow[]> {
  return asMigrator(
    (m) => m<AuditRow[]>`
      select command, outcome, actor_principal_id, actor_kind, on_behalf_of_user_id, input_json,
             after_json
        from audit_logs where request_id = ${requestId} order by created_at, command`,
  );
}

/** The principal without the named permissions, as a grant taken away reads it. */
const without = (who: Principal, ...keys: PermissionKey[]): Principal => ({
  ...who,
  permissions: who.permissions.filter((g) => !keys.includes(g.key)),
});

let exec: Person;
let colleague: Person;
const tag = newTag();

beforeAll(async () => {
  exec = await person('executive', `Aaexec ${tag}`, [1, 2]);
  colleague = await person('tele_caller_cc', `Aasuresh ${tag}`);
});

describe('VOICE_COMMAND_TYPES', () => {
  it('offers exactly the contract’s types, each an agent action type with its command', () => {
    expect(Object.keys(VOICE_COMMAND_TYPES).sort()).toEqual([...VOICE_COMMAND_ACTION_TYPES].sort());
    for (const name of VOICE_COMMAND_ACTION_TYPES) {
      const type = VOICE_COMMAND_TYPES[name];
      expect({ name, command: type.action.command?.name }).toEqual({ name, command: name });
    }
  });

  it('keeps the minutes to confirm equal to the database’s', async () => {
    const [row] = await asMigrator(
      (m) => m<{ minutes: number }[]>`select app.voice_command_confirm_minutes() as minutes`,
    );
    expect(row?.minutes).toBe(AGENT_DEFAULTS.voice.command.confirmMinutes);
  });
});

describe('voice.session.start in Command mode', () => {
  it('lists only the types the speaker holds, and refuses a person who holds none', async () => {
    const { grant } = await commandSession(exec.principal, [1]);
    expect(grant.commandTypes).toEqual(['crm.task.create', 'crm.opportunity.assign']);
    expect(grant.mode).toBe('command');
    // Without crm.lead.assign, only the task.
    const narrow = without(exec.principal, 'crm.lead.assign');
    expect(voiceCommandTypesFor(narrow.permissions)).toEqual(['crm.task.create']);
    const narrowed = await executeCommand(narrow, { entityIds: [1] }, startVoiceSession, {
      mode: 'command',
      consentRecording: false,
    });
    expect(narrowed.commandTypes).toEqual(['crm.task.create']);
    // Without crm.lead.write, none: refused before anything is written.
    const none = without(exec.principal, 'crm.lead.write');
    await expect(
      executeCommand(none, { entityIds: [1] }, startVoiceSession, {
        mode: 'command',
        consentRecording: false,
      }),
    ).rejects.toMatchObject({ code: 'forbidden', details: { reason: 'voice_command_none' } });
    // Ask and Teach offer none.
    const ask = await executeCommand(exec.principal, { entityIds: [1] }, startVoiceSession, {
      mode: 'ask',
      consentRecording: false,
    });
    expect(ask.commandTypes).toEqual([]);
  });
});

describe('voice.command.propose: nothing runs without the tap', () => {
  it('files one proposal for one reading, and makes no task, no owner change and no event', async () => {
    const name = `Ramesh ${newTag()}`;
    const leadId = await lead(exec.principal, 1, name);
    const owner = await ownerOf(leadId);
    const events = await eventsAbout(leadId);
    const { voice } = await commandSession(exec.principal, [1]);
    const requestId = newId();
    const filed = await propose(voice, callback(name), requestId);
    expect(filed).toEqual({ outcome: 'filed', groupId: filed.groupId, choices: 1 });
    const [row, ...rest] = await groupRows(filed.groupId);
    expect(rest).toEqual([]);
    expect(row).toMatchObject({ state: 'proposed', entity_id: 1, result_id: null });
    expect(row?.input_json).toEqual({
      entityId: 1,
      opportunityId: leadId,
      kind: 'callback',
      dueAt: expect.any(String) as string,
    });
    // 10:00 tomorrow in India.
    expect(row?.input_json.dueAt).toBe(new Date(`${TOMORROW}T04:30:00.000Z`).toISOString());
    expect(await tasksOn(leadId)).toEqual([]);
    expect(await ownerOf(leadId)).toBe(owner);
    expect(await eventsAbout(leadId)).toBe(events);
    // The audit row names the session and its person, the type and the readings, never the words.
    expect(await auditRows(requestId)).toEqual([
      {
        command: 'voice.command.propose',
        outcome: 'ok',
        actor_principal_id: voice.voiceSessionId,
        actor_kind: 'voice_session',
        on_behalf_of_user_id: exec.principal.id,
        input_json: { actionType: 'crm.task.create' },
        after_json: { actionType: 'crm.task.create', readings: 1 },
      },
    ]);
    expect(JSON.stringify(await auditRows(requestId))).not.toContain(name);
  });

  it('files an assignment without giving the lead to anyone', async () => {
    const name = `Gopal ${newTag()}`;
    const leadId = await lead(exec.principal, 1, name);
    const events = await eventsAbout(leadId);
    const { voice } = await commandSession(exec.principal, [1]);
    const filed = await propose(voice, {
      actionType: 'crm.opportunity.assign',
      lead: name,
      person: colleague.name,
    });
    expect(filed.outcome).toBe('filed');
    const [row] = await groupRows(filed.groupId);
    expect(row?.input_json).toEqual({
      entityId: 1,
      opportunityId: leadId,
      ownerId: colleague.principal.id,
    });
    expect(await ownerOf(leadId)).toBe(exec.principal.id);
    expect(await eventsAbout(leadId)).toBe(events);
  });
});

describe('voice.command.propose: the speaker’s permissions only', () => {
  it('is refused without voice.use, to a person’s browser, to an agent and outside Command', async () => {
    const name = `Kishan ${newTag()}`;
    await lead(exec.principal, 1, name);
    const { voice } = await commandSession(exec.principal, [1]);
    await expect(propose(without(voice, 'voice.use'), callback(name))).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(propose(exec.principal, callback(name))).rejects.toMatchObject({
      code: 'forbidden',
      details: { reason: 'voice_command_session_only' },
    });
    const agent = principalFor('agent:copilot', [1], {
      permissions: [
        { key: 'voice.use', scope: 'all' },
        ...principalFor('agent:copilot').permissions,
      ],
    });
    await expect(propose(agent, callback(name))).rejects.toMatchObject({
      code: 'forbidden',
      details: { reason: 'people_only' },
    });
    const ask = await executeCommand(exec.principal, { entityIds: [1] }, startVoiceSession, {
      mode: 'ask',
      consentRecording: false,
    });
    const askVoice = voiceSessionPrincipal(exec.principal, ask.sessionId, ask.entity_ids);
    if (askVoice === undefined) throw new Error('no voice principal');
    await expect(propose(askVoice, callback(name))).rejects.toMatchObject({
      code: 'forbidden',
      details: { reason: 'voice_command_session_only' },
    });
  });

  it('refuses a type the speaker does not hold, and writes no row', async () => {
    const name = `Bhola ${newTag()}`;
    const leadId = await lead(exec.principal, 1, name);
    const narrow = without(exec.principal, 'crm.lead.assign');
    const { voice } = await commandSession(narrow, [1]);
    await expect(
      propose(voice, { actionType: 'crm.opportunity.assign', lead: name, person: 'self' }),
    ).rejects.toMatchObject({
      code: 'forbidden',
      details: { reason: 'voice_command_not_allowed' },
    });
    // Nor a task for someone else, which needs crm.lead.assign too.
    await expect(propose(voice, callback(name, colleague.name))).rejects.toMatchObject({
      code: 'forbidden',
      details: { reason: 'voice_command_not_allowed' },
    });
    const [count] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from voice_commands where input_json ->> 'opportunityId' = ${leadId}`,
    );
    expect(count?.n).toBe(0);
  });

  it('finds no lead of another company, outside the session’s companies', async () => {
    const name = `Dinesh ${newTag()}`;
    await lead(exec.principal, 2, name);
    const { voice } = await commandSession(exec.principal, [1]);
    expect(await propose(voice, callback(name))).toEqual({
      outcome: 'not_found',
      missing: 'lead',
      choices: 0,
    });
  });
});

describe('voice.command.propose: resolution', () => {
  it('files two or three readings as one group, and answers too_many beyond', async () => {
    const twin = `Mohan ${newTag()}`;
    const twins = [await lead(exec.principal, 1, twin), await lead(exec.principal, 1, twin)];
    const many = `Hari ${newTag()}`;
    for (let i = 0; i < 4; i += 1) await lead(exec.principal, 1, many);
    const { voice } = await commandSession(exec.principal, [1]);
    const pair = await propose(voice, callback(twin));
    expect(pair).toMatchObject({ outcome: 'filed', choices: 2 });
    const rows = await groupRows(pair.groupId);
    expect(rows.map((r) => r.input_json.opportunityId).sort()).toEqual([...twins].sort());
    expect(await propose(voice, callback(many))).toEqual({ outcome: 'too_many', choices: 4 });
  });

  it('answers not_found for no lead or no person, files `self` as the speaker, refuses a past time', async () => {
    const name = `Prakash ${newTag()}`;
    const leadId = await lead(exec.principal, 1, name);
    const { voice } = await commandSession(exec.principal, [1]);
    expect(await propose(voice, callback(`Nobody ${newTag()}`))).toMatchObject({
      outcome: 'not_found',
      missing: 'lead',
    });
    expect(await propose(voice, callback(name, `Nobody ${newTag()}`))).toMatchObject({
      outcome: 'not_found',
      missing: 'person',
    });
    const self = await propose(voice, {
      actionType: 'crm.opportunity.assign',
      lead: name,
      person: 'self',
    });
    const [row] = await groupRows(self.groupId);
    expect(row?.input_json).toEqual({
      entityId: 1,
      opportunityId: leadId,
      ownerId: exec.principal.id,
    });
    await expect(propose(voice, callback(name, 'self', dayInIndia(-1)))).rejects.toMatchObject({
      code: 'validation_failed',
      details: { reason: 'voice_command_time_past' },
    });
  });

  it('refuses a form with another field, an amount or words outside Roman script', async () => {
    const { voice } = await commandSession(exec.principal, [1]);
    for (const spoken of [
      { ...callback('Ramesh'), opportunityId: newId() },
      { ...callback('Ramesh'), amount: 5000 },
      { actionType: 'sales.discount.give', lead: 'Ramesh', person: 'self' },
      callback('रमेश'),
    ]) {
      await expect(propose(voice, spoken as VoiceCommandSpoken)).rejects.toMatchObject({
        code: 'validation_failed',
      });
    }
  });
});

describe('voice.command.confirm and discard', () => {
  it('are refused to the voice session; another person finds nothing', async () => {
    const name = `Jagdish ${newTag()}`;
    await lead(exec.principal, 1, name);
    const { voice } = await commandSession(exec.principal, [1]);
    const filed = await propose(voice, callback(name));
    const [row] = await groupRows(filed.groupId);
    const commandId = row?.id ?? '';
    await expect(
      executeCommand(voice, { entityIds: [1] }, confirmVoiceCommand, { commandId }),
    ).rejects.toMatchObject({ code: 'forbidden', details: { reason: 'people_only' } });
    await expect(
      executeCommand(voice, { entityIds: [1] }, discardVoiceCommand, { groupId: filed.groupId }),
    ).rejects.toMatchObject({ code: 'forbidden', details: { reason: 'people_only' } });
    const other = await person('executive', `Aaother ${newTag()}`);
    await expect(
      executeCommand(other.principal, { entityIds: [1] }, confirmVoiceCommand, { commandId }),
    ).rejects.toMatchObject({ code: 'not_found', details: { reason: 'voice_command_missing' } });
    await expect(
      executeCommand(other.principal, { entityIds: [1] }, discardVoiceCommand, {
        groupId: filed.groupId,
      }),
    ).rejects.toMatchObject({ code: 'not_found' });
    // The person acting in another company finds nothing either.
    await expect(
      executeCommand(exec.principal, { entityIds: [2] }, confirmVoiceCommand, { commandId }),
    ).rejects.toMatchObject({ code: 'not_found', details: { reason: 'voice_command_missing' } });
    await expect(
      executeCommand(exec.principal, { entityIds: [2] }, discardVoiceCommand, {
        groupId: filed.groupId,
      }),
    ).rejects.toMatchObject({ code: 'not_found' });
    expect((await groupRows(filed.groupId))[0]?.state).toBe('proposed');
  });

  it('runs the command as the person, discards the other readings, and runs once', async () => {
    const twin = `Sohan ${newTag()}`;
    const leads = [await lead(exec.principal, 1, twin), await lead(exec.principal, 1, twin)];
    const { voice } = await commandSession(exec.principal, [1]);
    const filed = await propose(voice, callback(twin, colleague.name));
    const rows = await groupRows(filed.groupId);
    expect(rows).toHaveLength(2);
    const chosen = rows[0];
    if (chosen === undefined) throw new Error('no reading');
    const chosenLead = String(chosen.input_json.opportunityId);
    const requestId = newId();
    const decided = await executeCommand(
      exec.principal,
      { entityIds: [1], requestId },
      confirmVoiceCommand,
      { commandId: chosen.id },
      { idempotencyKey: chosen.id },
    );
    expect(decided).toEqual({ groupId: filed.groupId, confirmedId: chosen.id, discarded: 1 });
    const made = await tasksOn(chosenLead);
    expect(made).toEqual([
      { id: made[0]?.id, assignee_id: colleague.principal.id, kind: 'callback' },
    ]);
    const after = await groupRows(filed.groupId);
    expect(after.map((r) => [r.id, r.state, r.result_id])).toEqual(
      rows.map((r) =>
        r.id === chosen.id ? [r.id, 'confirmed', made[0]?.id] : [r.id, 'discarded', null],
      ),
    );
    expect(await tasksOn(leads.find((l) => l !== chosenLead) ?? '')).toEqual([]);
    // The task's audit row is the person's own, as from the screen.
    const audit = await auditRows(requestId);
    expect(
      audit.map((r) => [
        r.command,
        r.outcome,
        r.actor_principal_id,
        r.actor_kind,
        r.on_behalf_of_user_id,
      ]),
    ).toEqual([
      ['crm.task.create', 'ok', exec.principal.id, 'user', null],
      // One row for the reading confirmed and one for the reading discarded beside it.
      ['voice.command.confirm', 'ok', exec.principal.id, 'user', null],
      ['voice.command.confirm', 'ok', exec.principal.id, 'user', null],
    ]);
    // A second tap: the same key answers as before; another key is refused; one task in all.
    expect(
      await executeCommand(
        exec.principal,
        { entityIds: [1] },
        confirmVoiceCommand,
        { commandId: chosen.id },
        { idempotencyKey: chosen.id },
      ),
    ).toEqual(decided);
    await expect(
      executeCommand(exec.principal, { entityIds: [1] }, confirmVoiceCommand, {
        commandId: chosen.id,
      }),
    ).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'voice_command_transition_not_allowed' },
    });
    expect(await tasksOn(chosenLead)).toHaveLength(1);
  });

  it('decides a group across companies whole, and confirms one reading of it only', async () => {
    // One request heard in two companies: a lead of the name in each, one group of two readings.
    const twin = `Bhola ${newTag()}`;
    const leads = [await lead(exec.principal, 1, twin), await lead(exec.principal, 2, twin)];
    const { voice } = await commandSession(exec.principal, [1, 2]);
    const filed = await propose(voice, callback(twin));
    const rows = await groupRows(filed.groupId);
    expect(rows.map((r) => r.entity_id).sort()).toEqual([1, 2]);
    // A request narrowed to one company sees one reading, and decides nothing.
    for (const row of rows) {
      const narrowed = { entityIds: [row.entity_id] };
      await expect(
        executeCommand(exec.principal, narrowed, confirmVoiceCommand, { commandId: row.id }),
      ).rejects.toMatchObject({
        code: 'forbidden',
        details: { reason: 'voice_command_group_hidden' },
      });
      await expect(
        executeCommand(exec.principal, narrowed, discardVoiceCommand, { groupId: filed.groupId }),
      ).rejects.toMatchObject({ details: { reason: 'voice_command_group_hidden' } });
    }
    expect((await groupRows(filed.groupId)).map((r) => r.state)).toEqual(['proposed', 'proposed']);
    for (const leadId of leads) expect(await tasksOn(leadId)).toEqual([]);
    // Covering both, the person confirms one, and the other is put aside in the same step.
    const chosen = rows.find((r) => r.entity_id === 2);
    const decided = await executeCommand(
      exec.principal,
      { entityIds: [1, 2] },
      confirmVoiceCommand,
      {
        commandId: chosen?.id ?? '',
      },
    );
    expect(decided).toEqual({ groupId: filed.groupId, confirmedId: chosen?.id, discarded: 1 });
    expect((await groupRows(filed.groupId)).map((r) => [r.entity_id, r.state]).sort()).toEqual([
      [1, 'discarded'],
      [2, 'confirmed'],
    ]);
    expect(await tasksOn(leads[0] ?? '')).toEqual([]);
    expect(await tasksOn(leads[1] ?? '')).toHaveLength(1);
  });

  it('refuses a second confirmed reading of a group in the database, and runs nothing', async () => {
    const twin = `Kishan ${newTag()}`;
    await lead(exec.principal, 1, twin);
    await lead(exec.principal, 1, twin);
    const { voice } = await commandSession(exec.principal, [1]);
    const filed = await propose(voice, callback(twin));
    const [first, second] = await groupRows(filed.groupId);
    if (first === undefined || second === undefined) throw new Error('two readings expected');
    // A reading confirmed past the command (as the owner, the guard held), the other still open.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`alter table voice_commands disable trigger voice_commands_guard`;
        await tx`update voice_commands set state = 'confirmed', decided_at = now(),
                                           result_id = ${newId()} where id = ${first.id}`;
        await tx`alter table voice_commands enable trigger voice_commands_guard`;
      }),
    );
    await expect(
      executeCommand(exec.principal, { entityIds: [1] }, confirmVoiceCommand, {
        commandId: second.id,
      }),
    ).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'voice_command_transition_not_allowed' },
    });
    expect((await groupRows(filed.groupId)).find((r) => r.id === second.id)?.state).toBe(
      'proposed',
    );
    expect(await tasksOn(String(second.input_json.opportunityId))).toEqual([]);
  });

  it('gives a lead to the person named when confirmed', async () => {
    const name = `Ratan ${newTag()}`;
    const leadId = await lead(exec.principal, 1, name);
    const { voice } = await commandSession(exec.principal, [1]);
    const filed = await propose(voice, {
      actionType: 'crm.opportunity.assign',
      lead: name,
      person: colleague.name,
    });
    const [row] = await groupRows(filed.groupId);
    await executeCommand(exec.principal, { entityIds: [1] }, confirmVoiceCommand, {
      commandId: row?.id ?? '',
    });
    expect(await ownerOf(leadId)).toBe(colleague.principal.id);
    expect((await groupRows(filed.groupId))[0]).toMatchObject({
      state: 'confirmed',
      result_id: leadId,
    });
  });

  it('refuses an expired proposal, and a confirm whose grant was taken away writes nothing', async () => {
    const name = `Lakhan ${newTag()}`;
    const leadId = await lead(exec.principal, 1, name);
    const { voice } = await commandSession(exec.principal, [1]);
    const late = await propose(voice, callback(name));
    const [lateRow] = await groupRows(late.groupId);
    // 16 minutes on, by the command's clock.
    const later = new Date(Date.now() + 16 * 60_000);
    await expect(
      executeCommand(
        exec.principal,
        { entityIds: [1] },
        confirmVoiceCommand,
        { commandId: lateRow?.id ?? '' },
        { now: later },
      ),
    ).rejects.toMatchObject({ code: 'conflict', details: { reason: 'voice_command_expired' } });
    await expect(
      executeCommand(
        exec.principal,
        { entityIds: [1] },
        discardVoiceCommand,
        { groupId: late.groupId },
        { now: later },
      ),
    ).rejects.toMatchObject({ code: 'conflict', details: { reason: 'voice_command_expired' } });

    // The lead write grant is taken away between the filing and the tap.
    const taken = await propose(voice, callback(name));
    const [takenRow] = await groupRows(taken.groupId);
    await expect(
      executeCommand(
        without(exec.principal, 'crm.lead.write'),
        { entityIds: [1] },
        confirmVoiceCommand,
        { commandId: takenRow?.id ?? '' },
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
    expect((await groupRows(taken.groupId))[0]).toMatchObject({
      state: 'proposed',
      result_id: null,
    });
    expect(await tasksOn(leadId)).toEqual([]);
  });

  it('discards the whole group, and the cards read the names under the viewer', async () => {
    const twin = `Ganesh ${newTag()}`;
    await lead(exec.principal, 1, twin);
    await lead(exec.principal, 1, twin);
    const { voice } = await commandSession(exec.principal, [1]);
    const filed = await propose(voice, callback(twin, colleague.name));
    const cards = await asPrincipal(exec.principal, (ctx) =>
      listVoiceCommands(ctx, { groupId: filed.groupId }),
    );
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      expect(card).toMatchObject({
        groupId: filed.groupId,
        actionType: 'crm.task.create',
        state: 'proposed',
        expired: false,
        customerName: twin,
        village: `Gaon ${twin}`,
        personName: colleague.name,
        forSelf: false,
        taskKind: 'callback',
      });
    }
    const open = await asPrincipal(exec.principal, (ctx) => listVoiceCommands(ctx, {}));
    expect(open.filter((c) => c.groupId === filed.groupId)).toHaveLength(2);
    // Another person reads none of them.
    const other = await person('executive', `Aaother ${newTag()}`);
    expect(
      await asPrincipal(other.principal, (ctx) =>
        listVoiceCommands(ctx, { groupId: filed.groupId }),
      ),
    ).toEqual([]);

    const decided = await executeCommand(exec.principal, { entityIds: [1] }, discardVoiceCommand, {
      groupId: filed.groupId,
    });
    expect(decided).toEqual({ groupId: filed.groupId, confirmedId: null, discarded: 2 });
    expect((await groupRows(filed.groupId)).map((r) => r.state)).toEqual([
      'discarded',
      'discarded',
    ]);
    // Discarded already: a second discard is refused.
    await expect(
      executeCommand(exec.principal, { entityIds: [1] }, discardVoiceCommand, {
        groupId: filed.groupId,
      }),
    ).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'voice_command_transition_not_allowed' },
    });
  });

  it('shows a proposal lately expired as expired among the open ones', async () => {
    const name = `Sunder ${newTag()}`;
    await lead(exec.principal, 1, name);
    const { voice } = await commandSession(exec.principal, [1]);
    const filed = await propose(voice, callback(name));
    const later = new Date(Date.now() + 16 * 60_000);
    const open = await asPrincipal(exec.principal, (ctx) => listVoiceCommands(ctx, {}, later));
    expect(open.find((c) => c.groupId === filed.groupId)).toMatchObject({ expired: true });
    const muchLater = new Date(Date.now() + 40 * 60_000);
    const gone = await asPrincipal(exec.principal, (ctx) => listVoiceCommands(ctx, {}, muchLater));
    expect(gone.find((c) => c.groupId === filed.groupId)).toBeUndefined();
  });
});

describe('listVoiceCommandLinks: what a confirmed request changed (vs-assistants)', () => {
  const links = (who: Principal, commandIds: readonly string[]) =>
    asPrincipal(who, (ctx) => listVoiceCommandLinks(ctx, { commandIds: [...commandIds] }));
  const accountOf = async (leadId: string) =>
    (
      await asMigrator(
        (m) =>
          m<{ account_id: string }[]>`select account_id from opportunities where id = ${leadId}`,
      )
    )[0]?.account_id;

  /** One request of the Executive's, confirmed unless told otherwise. */
  async function request(spoken: (name: string) => VoiceCommandSpoken, confirm = true) {
    const name = `Mohan ${newTag()}`;
    const leadId = await lead(exec.principal, 1, name);
    const { voice } = await commandSession(exec.principal, [1]);
    const filed = await propose(voice, spoken(name));
    const [row] = await groupRows(filed.groupId);
    if (row === undefined) throw new Error('nothing was filed');
    if (confirm) {
      await executeCommand(exec.principal, { entityIds: [1] }, confirmVoiceCommand, {
        commandId: row.id,
      });
    }
    return { id: row.id, leadId, accountId: await accountOf(leadId) };
  }

  it('names the lead, its customer and the callback made, or the lead given to a person', async () => {
    const asked = await request((name) => callback(name));
    const given = await request((name) => ({
      actionType: 'crm.opportunity.assign',
      lead: name,
      person: colleague.name,
    }));
    const [task] = await tasksOn(asked.leadId);
    const found = await links(exec.principal, [given.id, asked.id]);
    expect(new Map(found.map((l) => [l.commandId, l]))).toEqual(
      new Map([
        [
          asked.id,
          {
            commandId: asked.id,
            entityId: 1,
            opportunityId: asked.leadId,
            accountId: asked.accountId,
            taskId: task?.id,
          },
        ],
        [
          given.id,
          {
            commandId: given.id,
            entityId: 1,
            opportunityId: given.leadId,
            accountId: given.accountId,
            taskId: null,
          },
        ],
      ]),
    );
  });

  it('answers the speaker alone, in the request’s companies, and only what was confirmed', async () => {
    const asked = await request((name) => callback(name));
    const waiting = await request((name) => callback(name), false);
    expect(await links(exec.principal, [asked.id, waiting.id])).toHaveLength(1);
    const other = await person('executive', `Aalinks ${newTag()}`, [1, 2]);
    expect(await links(other.principal, [asked.id])).toEqual([]);
    expect(await links({ ...exec.principal, entityIds: [2] }, [asked.id])).toEqual([]);
    // Without the lead they keep their own request, and no customer.
    const [blind] = await links(without(exec.principal, 'crm.lead.read', 'crm.account.read'), [
      asked.id,
    ]);
    expect(blind).toMatchObject({ opportunityId: asked.leadId, accountId: null });
    await expect(links(without(exec.principal, 'voice.use'), [asked.id])).rejects.toMatchObject({
      code: 'forbidden',
    });
  });
});
