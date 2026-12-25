// VC1's journeys (`e2e/voice-command.spec.ts`), seeded on the host. Per project, in company 1, the
// leads of `VOICE_COMMAND_JOURNEY` (two of one name for the choice), and the spoken requests filed
// as the Executive's and the General Manager's own Command sessions through
// `voice.command.propose`, exactly as the voice worker files them, so no model is called. Each
// session is then ended, and the owner puts its minutes back to 0 (an ended session counts at least
// the minute it started in), so the day's minutes the other voice journeys read stay whole. The
// owner then moves each proposal's filing back two hours (so no reload of
// `/voice` lists it: the journeys reach each one by its group, as the room names it) and gives it
// twelve hours to be decided, or, for the expired one, an expiry an hour ago; the journeys run
// long after the seed, past the fifteen minutes a proposal is open for.
import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type RoleKey,
  type VoiceCommandProposalDto,
  type VoiceCommandSpoken,
} from '@shakti/contracts';
import { asMigrator, principalFor } from '@shakti/db/testing';
import {
  createLead,
  executeCommand,
  proposeVoiceCommand,
  recordVoiceSession,
  startVoiceSession,
  voiceSessionPrincipal,
} from '@shakti/domain';
import {
  PROJECTS,
  VOICE_COMMAND_JOURNEY,
  type ProjectName,
  type VoiceCommandJourneySeed,
} from '../support/users';

const J = VOICE_COMMAND_JOURNEY;
const E = J.company.entityId;
const workers = principalFor('system:workers', [], { id: SYSTEM_WORKERS_PRINCIPAL_ID });

/** A mobile of this journey's own range: project, lead and copy. */
const phoneOf = (project: number, lead: number, copy: number) =>
  `+917300${String(project)}${String(lead)}${String(copy).padStart(4, '0')}`;

/** The leads of a name the owner made in company 1, at least `count` of them; answers the ids. */
async function ensureLeads(
  owner: { id: string; roleKey: RoleKey; entityIds: readonly number[] },
  name: string,
  villages: readonly string[],
  phones: readonly string[],
): Promise<{ id: string; accountId: string }[]> {
  const found = await asMigrator(
    (m) => m<{ id: string; account_id: string }[]>`
      select o.id, o.account_id
        from opportunities o
        join accounts a on a.id = o.account_id
       where o.entity_id = ${E} and a.name = ${name} and o.archived_at is null
       order by o.created_at`,
  );
  const principal = principalFor(owner.roleKey, owner.entityIds, { id: owner.id });
  for (let i = found.length; i < villages.length; i += 1) {
    const made = await executeCommand(principal, { entityIds: [E] }, createLead, {
      entityId: E,
      pipelineKey: 'farmer_pumps',
      contact: { name, phone: phones[i] ?? '' },
      account: { type: 'farm', name },
      site: { type: 'borewell', village: villages[i] ?? '', pin: '303601' },
      consent: {
        channel: 'whatsapp',
        purpose: 'service',
        source: 'walk_in_form',
        textVersion: 'v1',
      },
      sourceCode: 'walk_in',
    });
    found.push({ id: made.id, account_id: made.account.id });
  }
  return found.map((l) => ({ id: l.id, accountId: l.account_id }));
}

/**
 * Files spoken requests as the person's own Command session, then ends the session and puts its
 * minutes back to 0. Throws when a request is not filed as the journey expects.
 */
async function fileAs(
  person: { id: string; roleKey: RoleKey; entityIds: readonly number[] },
  requests: { spoken: VoiceCommandSpoken; choices: number }[],
): Promise<string[]> {
  const principal = principalFor(person.roleKey, person.entityIds, { id: person.id });
  const grant = await executeCommand(principal, { entityIds: [E] }, startVoiceSession, {
    mode: 'command',
    consentRecording: false,
    entityId: E,
  });
  const voice = voiceSessionPrincipal(principal, grant.sessionId, grant.entity_ids);
  if (voice === undefined) throw new Error('the voice command seed has no voice principal');
  const groups: string[] = [];
  try {
    for (const { spoken, choices } of requests) {
      const filed: VoiceCommandProposalDto = await executeCommand(
        voice,
        { entityIds: voice.entityIds },
        proposeVoiceCommand,
        spoken,
        { drawnFor: undefined, idempotencyKey: newId() },
      );
      if (filed.outcome !== 'filed' || filed.groupId === undefined || filed.choices !== choices) {
        throw new Error(
          `the voice command seed filed ${spoken.lead} as ${filed.outcome} with ${String(filed.choices)} readings`,
        );
      }
      groups.push(filed.groupId);
    }
  } finally {
    await executeCommand(workers, { entityIds: [] }, recordVoiceSession, {
      sessionId: grant.sessionId,
      endedAt: new Date().toISOString(),
      minutes: 0,
    });
    // `app.record_voice_session()` counts an ended session's elapsed time rounded up to the
    // minute, so this one would take a minute of the person's day per project; the owner gives it
    // back, so `voice.spec.ts` sees the day's 30 minutes whole.
    await asMigrator((m) => m`update voice_sessions set minutes = 0 where id = ${grant.sessionId}`);
  }
  return groups;
}

/** Moves the groups' filing back two hours, open for twelve more, or expired an hour ago. */
async function retime(open: readonly string[], expired: readonly string[]): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`alter table voice_commands disable trigger voice_commands_guard`;
      await tx`update voice_commands
                  set created_at = now() - interval '2 hours', expires_at = now() + interval '12 hours'
                where group_id = any(${[...open]}::uuid[])`;
      await tx`update voice_commands
                  set created_at = now() - interval '2 hours', expires_at = now() - interval '1 hour'
                where group_id = any(${[...expired]}::uuid[])`;
      await tx`alter table voice_commands enable trigger voice_commands_guard`;
    }),
  );
}

export async function ensureVoiceCommandJourneys(people: {
  executive: string;
  gm: string;
}): Promise<VoiceCommandJourneySeed> {
  const executive = {
    id: people.executive,
    roleKey: 'executive' as const,
    entityIds: [1, 2, 3, 4],
  };
  const gm = { id: people.gm, roleKey: 'general_manager' as const, entityIds: [1] };
  const groups = {} as VoiceCommandJourneySeed['groups'];
  const callbackAccounts = {} as Record<ProjectName, string>;
  const when = { date: J.date, time: J.time };
  for (const [p, project] of PROJECTS.entries()) {
    const leads = J.leads[project];
    const [callbackLead] = await ensureLeads(
      executive,
      leads.callback.name,
      [leads.callback.village],
      [phoneOf(p, 1, 1)],
    );
    await ensureLeads(executive, leads.twins.name, leads.twins.villages, [
      phoneOf(p, 2, 1),
      phoneOf(p, 2, 2),
    ]);
    await ensureLeads(executive, leads.discard.name, [leads.discard.village], [phoneOf(p, 3, 1)]);
    await ensureLeads(executive, leads.expired.name, [leads.expired.village], [phoneOf(p, 4, 1)]);
    await ensureLeads(
      executive,
      leads.assignment.name,
      [leads.assignment.village],
      [phoneOf(p, 5, 1)],
    );
    callbackAccounts[project] = callbackLead?.accountId ?? '';
    const task = (lead: string, person: string) =>
      ({ actionType: 'crm.task.create', lead, person, kind: 'callback', ...when }) as const;
    const [callback = '', twins = '', discard = '', expired = ''] = await fileAs(executive, [
      { spoken: task(leads.callback.name, J.person), choices: 1 },
      { spoken: task(leads.twins.name, 'self'), choices: 2 },
      { spoken: { ...task(leads.discard.name, 'self'), kind: 'follow_up' }, choices: 1 },
      { spoken: task(leads.expired.name, 'self'), choices: 1 },
    ]);
    const [assignment = ''] = await fileAs(gm, [
      {
        spoken: {
          actionType: 'crm.opportunity.assign',
          lead: leads.assignment.name,
          person: J.person,
        },
        choices: 1,
      },
    ]);
    await retime([callback, twins, discard, assignment], [expired]);
    groups[project] = { callback, twins, discard, expired, assignment };
  }
  return { groups, callbackAccounts };
}
