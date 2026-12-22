import {
  ConfirmVoiceCommandInput,
  DiscardVoiceCommandInput,
  DomainError,
  hasGrant,
  IdSchema,
  newId,
  ProposeVoiceCommandInput,
  VoiceCommandDecisionDto,
  VoiceCommandProposalDto,
  type LeadAssigneeDto,
  type VoiceCommandState,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { asc, eq, sql } from 'drizzle-orm';
import { AGENT_DEFAULTS } from '../../ai/agent-defaults';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { listLeadAssignees } from '../../queries/crm/list-lead-assignees';
import { searchLeads } from '../../queries/crm/search-leads';
import { liveVoiceSessionFacts } from '../../queries/voice/sessions';
import { transition } from '../../state-machines/define-machine';
import {
  voiceCommandMachine,
  type VoiceCommandEvent,
} from '../../state-machines/machines/voice-command';
import {
  holdsVoiceCommandType,
  indiaInstant,
  nameAnswers,
  VOICE_COMMAND_TYPES,
  voiceCommandTypeOf,
  type VoiceReading,
} from './command-types';

// VC1 Voice Command mode (docs/03-roadmap-appendix/phase6.md §5, BLUEPRINT §9.2, SECURITY §3.4):
// a spoken request is filed by the person's own Command session as proposals of an existing
// action type (`voice.command.propose`), and nothing runs until the person, at the screen, confirms
// one (`voice.command.confirm`): then the type's command runs as them, through `ctx.run`, under
// their own grants and policies, and is audited as from the screen. The voice session can never
// confirm or discard: both are for people only, without the voice-session opt-in.

const SETTINGS = AGENT_DEFAULTS.voice.command;

type VoiceCommandRow = typeof schema.voiceCommands.$inferSelect;

/** A request's readings, as many as were found up to one more than a choice offers. */
type Found =
  | { outcome: 'not_found'; missing: 'lead' | 'person' }
  | { outcome: 'too_many'; choices: number }
  | { outcome: 'readings'; readings: VoiceReading[] };

/** The people a request names in one company: the speaker, or those whose name answers. */
async function peopleIn(
  ctx: CommandContext,
  heard: string,
  entityId: number,
): Promise<VoiceReading['person'][]> {
  if (heard === 'self') return [{ self: true }];
  // Naming someone else needs the speaker's own `crm.lead.assign`, as both commands ask.
  if (!hasGrant(ctx.principal.permissions, 'crm.lead.assign', 'own')) {
    throw new DomainError('forbidden', 'the speaker may not give work to another person', {
      reason: 'voice_command_not_allowed',
    });
  }
  const people: LeadAssigneeDto[] = await listLeadAssignees(ctx, { entityId });
  return people
    .filter((p) => nameAnswers(heard, p.name))
    .map((p) => (p.id === ctx.principal.id ? { self: true } : { self: false, id: p.id }));
}

/**
 * The readings of a request: the leads the search finds in the session's companies, under the
 * speaker's own policies, each with the people of its company whose name answers.
 */
async function readingsOf(
  ctx: CommandContext,
  heard: { lead: string; person: string },
  dueAt: Date | undefined,
): Promise<Found> {
  const offered = SETTINGS.choicesOffered;
  const leads = await searchLeads(ctx, { q: heard.lead, limit: offered + 1 });
  if (leads.length === 0) return { outcome: 'not_found', missing: 'lead' };
  if (leads.length > offered) return { outcome: 'too_many', choices: leads.length };
  const byCompany = new Map<number, VoiceReading['person'][]>();
  const readings: VoiceReading[] = [];
  for (const lead of leads) {
    let people = byCompany.get(lead.entityId);
    if (people === undefined) {
      people = await peopleIn(ctx, heard.person, lead.entityId);
      byCompany.set(lead.entityId, people);
    }
    for (const person of people) {
      readings.push({
        lead: { id: lead.id, entityId: lead.entityId },
        person,
        ...(dueAt === undefined ? {} : { dueAt }),
      });
    }
  }
  if (readings.length === 0) return { outcome: 'not_found', missing: 'person' };
  if (readings.length > offered) return { outcome: 'too_many', choices: readings.length };
  return { outcome: 'readings', readings };
}

/**
 * `voice.command.propose` (`voice.use`, the person's own live Command session only): files a
 * spoken request as proposals, one per reading under one group, for the person to confirm on
 * screen. The steps, in order: the session is the person's own, live and in Command mode
 * (`voice_command_session_only`); the speaker holds the type's requirements
 * (`voice_command_not_allowed`); the day and time said in India are a time to come
 * (`voice_command_time_past`); the lead is found through the lead search in the session's
 * companies and the person among those who work on leads in each lead's company, under the
 * speaker's own policies; each reading is built as the command's own input and parsed by it. No
 * reading answers `not_found` naming the part not found, more than a choice offers answers
 * `too_many`, and neither writes a row. Nothing runs: no task, no new owner, no event of the
 * action. The audit row records the action type and the number of readings, never the words.
 */
export const proposeVoiceCommand = defineCommand({
  name: 'voice.command.propose',
  permission: 'voice.use',
  minScope: 'all',
  peopleOnly: true,
  voiceSession: true,
  input: ProposeVoiceCommandInput,
  output: VoiceCommandProposalDto,
  auditFields: ['actionType', 'readings'],
  // The words heard (a customer's or a colleague's name, a village, a title) never reach the
  // audit trail: only what was asked for.
  auditInput: (input) => ({ actionType: input.actionType }),
  async handler(ctx, input) {
    const { principal } = ctx;
    const sessionId = principal.voiceSessionId;
    if (principal.kind !== 'voice_session' || sessionId === undefined) {
      throw new DomainError('forbidden', 'only a Command session files a spoken request', {
        reason: 'voice_command_session_only',
      });
    }
    const session = await liveVoiceSessionFacts(ctx, ctx.now);
    if (session === undefined) {
      throw new DomainError('forbidden', 'the voice session has ended', {
        reason: 'voice_session_ended',
      });
    }
    if (session.mode !== 'command') {
      throw new DomainError('forbidden', 'only a Command session files a spoken request', {
        reason: 'voice_command_session_only',
      });
    }
    const type = VOICE_COMMAND_TYPES[input.actionType];
    if (!holdsVoiceCommandType(principal.permissions, type)) {
      throw new DomainError('forbidden', `the speaker may not ${type.name}`, {
        reason: 'voice_command_not_allowed',
      });
    }

    let dueAt: Date | undefined;
    if (input.actionType === 'crm.task.create') {
      dueAt = indiaInstant(input.date, input.time);
      if (dueAt === undefined) {
        throw new DomainError('validation_failed', 'the day said is not on the calendar', {
          issues: [{ path: 'date', message: 'invalid' }],
        });
      }
      if (dueAt.getTime() <= ctx.now.getTime()) {
        throw new DomainError('validation_failed', 'the time said has passed', {
          reason: 'voice_command_time_past',
        });
      }
    }

    const found = await readingsOf(ctx, input, dueAt);
    if (found.outcome === 'not_found') {
      return { outcome: 'not_found' as const, missing: found.missing, choices: 0 };
    }
    if (found.outcome === 'too_many') {
      return { outcome: 'too_many' as const, choices: found.choices };
    }

    transition(voiceCommandMachine, { state: null, expiresAt: null }, 'propose', {
      actor: { kind: 'principal', principal },
      now: ctx.now,
      params: {},
    });
    const groupId = newId();
    const rows = found.readings.map((reading) => {
      const built = type.input(input, reading, principal.id);
      const parsed = type.action.input.safeParse(built);
      if (!parsed.success) {
        throw new DomainError('validation_failed', `a reading is not a ${type.name} input`, {
          issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        });
      }
      return {
        id: newId(),
        entityId: reading.lead.entityId,
        sessionId,
        userId: principal.id,
        groupId,
        actionType: type.name,
        inputJson: parsed.data as Record<string, unknown>,
        // Set again by the guard from the database's clock and the minutes to confirm.
        expiresAt: new Date(ctx.now.getTime() + SETTINGS.confirmMinutes * 60_000),
      };
    });
    await ctx.tx.insert(schema.voiceCommands).values(rows);
    const companies = [...new Set(rows.map((r) => r.entityId))];
    ctx.audit({
      aggregateType: 'voice_command',
      aggregateId: groupId,
      entityId: companies.length === 1 ? (companies[0] ?? null) : null,
      after: { actionType: type.name, readings: rows.length },
    });
    return { outcome: 'filed' as const, groupId, choices: rows.length };
  },
});

/**
 * Every reading of the person's own group, locked in a fixed order so two decisions on one group
 * take turns. A group is decided whole or not at all: its readings may be in several companies,
 * and the request must cover each of them, so one spoken request never becomes two actions from
 * two requests narrowed to different companies (`voice_command_group_hidden`). The lock and the
 * count go through `app.voice_command_group_lock()`, which sees the person's readings in every
 * company; the rows themselves are read under the request's own policies. None visible is not
 * found.
 */
async function lockGroup(ctx: CommandContext, groupId: string): Promise<VoiceCommandRow[]> {
  const v = schema.voiceCommands;
  const [held] = (await ctx.tx.execute(
    sql`select app.voice_command_group_lock(${groupId}::uuid) as readings`,
  )) as unknown as { readings: number }[];
  const rows = await ctx.tx
    .select()
    .from(v)
    .where(eq(v.groupId, groupId))
    .orderBy(asc(v.id))
    .for('update');
  if (rows.length === 0) {
    throw new DomainError('not_found', `voice command group ${groupId} is not visible`, {
      reason: 'voice_command_missing',
    });
  }
  if (rows.length !== (held?.readings ?? 0)) {
    throw new DomainError(
      'forbidden',
      `voice command group ${groupId} has readings in a company the request does not cover`,
      { reason: 'voice_command_group_hidden' },
    );
  }
  return rows;
}

/** Fires a decision on one reading: refused when it is decided already or has expired. */
function decide(ctx: CommandContext, row: VoiceCommandRow, event: VoiceCommandEvent): void {
  transition(
    voiceCommandMachine,
    { state: row.state as VoiceCommandState, expiresAt: row.expiresAt },
    event,
    { actor: { kind: 'principal', principal: ctx.principal }, now: ctx.now, params: {} },
  );
}

/** Records a reading's decision and its audit row. */
async function record(
  ctx: CommandContext,
  row: VoiceCommandRow,
  state: 'confirmed' | 'discarded',
  resultId: string | null,
): Promise<void> {
  const v = schema.voiceCommands;
  await ctx.tx.update(v).set({ state, decidedAt: ctx.now, resultId }).where(eq(v.id, row.id));
  ctx.audit({
    aggregateType: 'voice_command',
    aggregateId: row.id,
    entityId: row.entityId,
    before: { state: row.state },
    after: { state },
  });
}

/** The group's other readings still open, put aside beside a decision. */
async function discardOthers(
  ctx: CommandContext,
  group: readonly VoiceCommandRow[],
  keptId: string | null,
): Promise<number> {
  const open = group.filter((r) => r.id !== keptId && r.state === 'proposed');
  for (const row of open) {
    decide(ctx, row, 'discard');
    await record(ctx, row, 'discarded', null);
  }
  return open.length;
}

/**
 * `voice.command.confirm` (`voice.use`, for people only, never the voice session): the person runs
 * one reading of their own proposal, while it is proposed and before it expires, with the group
 * locked. The type's command runs through `ctx.run` as the signed-in person, under their grants as
 * they are now, with the reading's input, exactly as from the screen (`agents.inbox.approve` runs
 * an agent's suggestion the same way); its id is recorded and the group's other readings are
 * discarded in the same transaction. A command that refuses rolls everything back, so the
 * proposal stays proposed and the page shows the command's own sentence.
 */
export const confirmVoiceCommand = defineCommand({
  name: 'voice.command.confirm',
  permission: 'voice.use',
  minScope: 'all',
  peopleOnly: true,
  input: ConfirmVoiceCommandInput,
  output: VoiceCommandDecisionDto,
  auditFields: ['state'],
  // One request, one action: a second confirmed reading of a group, however it was reached, is
  // refused by the database as the machine refuses a second decision.
  constraintReasons: {
    voice_commands_group_confirmed_idx: 'voice_command_transition_not_allowed',
  },
  async handler(ctx, input) {
    const v = schema.voiceCommands;
    const [target] = await ctx.tx
      .select({ groupId: v.groupId })
      .from(v)
      .where(eq(v.id, input.commandId))
      .limit(1);
    if (target === undefined) {
      throw new DomainError('not_found', `voice command ${input.commandId} is not visible`, {
        reason: 'voice_command_missing',
      });
    }
    const group = await lockGroup(ctx, target.groupId);
    const row = group.find((r) => r.id === input.commandId);
    if (row === undefined) {
      throw new DomainError('not_found', `voice command ${input.commandId} is not visible`, {
        reason: 'voice_command_missing',
      });
    }
    decide(ctx, row, 'confirm');
    const type = voiceCommandTypeOf(row.actionType);
    const command = type?.action.command;
    if (type === undefined || command === undefined) {
      throw new DomainError('internal', `voice command ${row.id} names no command`);
    }
    const made: unknown = await ctx.run(command, row.inputJson);
    const resultId = IdSchema.parse((made as { id?: unknown } | null)?.id);
    await record(ctx, row, 'confirmed', resultId);
    const discarded = await discardOthers(ctx, group, row.id);
    return { groupId: row.groupId, confirmedId: row.id, discarded };
  },
});

/**
 * `voice.command.discard` (`voice.use`, for people only, never the voice session): the person puts
 * aside every open reading of their own proposal, before it expires; nothing runs.
 */
export const discardVoiceCommand = defineCommand({
  name: 'voice.command.discard',
  permission: 'voice.use',
  minScope: 'all',
  peopleOnly: true,
  input: DiscardVoiceCommandInput,
  output: VoiceCommandDecisionDto,
  auditFields: ['state'],
  async handler(ctx, input) {
    const group = await lockGroup(ctx, input.groupId);
    const [first] = group;
    if (first !== undefined && !group.some((r) => r.state === 'proposed')) {
      // Every reading decided already: the machine refuses the first, as a second tap would be.
      decide(ctx, first, 'discard');
    }
    const discarded = await discardOthers(ctx, group, null);
    return { groupId: input.groupId, confirmedId: null, discarded };
  },
});
