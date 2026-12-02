import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../../ids';
import { SEARCH_MIN_CHARS } from '../../dto/search-text';
import { TaskTitle } from '../crm/tasks';

/**
 * Voice Command mode (VC1, docs/03-roadmap-appendix/phase6.md §5, BLUEPRINT §9.2, PRD AI-03): a
 * spoken request becomes a proposal of an existing action type, which the speaker confirms with a
 * tap on `/voice`. Nothing runs from speech alone: `voice.command.propose` files the proposal as
 * the session, and only the person at the screen confirms it (`voice.command.confirm`), which runs
 * the type's command as them.
 */

/**
 * The action types a spoken request may become (`voice_commands_action_type_check`): each is an
 * agent action type (`AGENT_ACTION_TYPES`), whose command and requirements the domain's
 * `VOICE_COMMAND_TYPES` take from there.
 */
export const VOICE_COMMAND_ACTION_TYPES = ['crm.task.create', 'crm.opportunity.assign'] as const;
export const VoiceCommandActionTypeSchema = z.enum(VOICE_COMMAND_ACTION_TYPES);
export type VoiceCommandActionType = z.infer<typeof VoiceCommandActionTypeSchema>;

/** A proposal's states (`voice_commands_state_check`, the `voice_command` machine). */
export const VOICE_COMMAND_STATES = ['proposed', 'confirmed', 'discarded'] as const;
export const VoiceCommandStateSchema = z.enum(VOICE_COMMAND_STATES);
export type VoiceCommandState = z.infer<typeof VoiceCommandStateSchema>;

/** The kinds of task a person may ask for by voice: a callback or a follow-up. */
export const VOICE_TASK_KINDS = ['callback', 'follow_up'] as const;

/**
 * Words as heard, in Roman script only: letters (with their accents), digits, spaces and the
 * marks a name or a village is written with. Anything else (another script, a symbol, a line
 * break) fails the parse, so nothing is filed.
 */
const ROMAN_WORDS = /^[\p{Script=Latin}\p{Nd} .,'’&()/-]+$/u;
const heard = (min: number, max: number) =>
  z.string().trim().min(min).max(max).regex(ROMAN_WORDS, 'roman_script');

/**
 * What was heard of the lead: a name, a village or the last digits of a phone, within what the
 * lead search takes (`SearchTextSchema`, 2 to 80 characters).
 */
export const VoiceHeardLead = heard(SEARCH_MIN_CHARS, 80);
/** What was heard of a person: a name, or `self` for the speaker. */
export const VoiceHeardPerson = z.union([z.literal('self'), heard(2, 80)]);

/** A day in India, as spoken: `YYYY-MM-DD`. */
export const VoiceDateSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);
/** A time of day in India, as spoken: `HH:MM`, on the 24-hour clock. */
export const VoiceTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

/**
 * A callback or follow-up on a lead, for a person, at a time in India (`crm.task.create`). No
 * amount, price, cost or id: the BOS finds the lead and the person itself, under the speaker's
 * own policies.
 */
export const VoiceSpokenTask = z
  .object({
    actionType: z.literal('crm.task.create'),
    lead: VoiceHeardLead,
    person: VoiceHeardPerson,
    kind: z.enum(VOICE_TASK_KINDS),
    date: VoiceDateSchema,
    time: VoiceTimeSchema,
    title: TaskTitle.regex(ROMAN_WORDS, 'roman_script').optional(),
  })
  .strict();
export type VoiceSpokenTask = z.infer<typeof VoiceSpokenTask>;

/** A lead given to a person (`crm.opportunity.assign`). */
export const VoiceSpokenAssignment = z
  .object({
    actionType: z.literal('crm.opportunity.assign'),
    lead: VoiceHeardLead,
    person: VoiceHeardPerson,
  })
  .strict();
export type VoiceSpokenAssignment = z.infer<typeof VoiceSpokenAssignment>;

/**
 * The spoken form of a request (VC1 point 4), one per offered action type. The worker parses each
 * tool call with it before it files anything, and `voice.command.propose` parses it again.
 */
export const VoiceCommandSpoken = z.discriminatedUnion('actionType', [
  VoiceSpokenTask,
  VoiceSpokenAssignment,
]);
export type VoiceCommandSpoken = z.infer<typeof VoiceCommandSpoken>;

/**
 * The tools the voice worker offers the model in a Command session, one per offered action type
 * (VC1 point 3). The model's call names the tool, and its input is the spoken form without
 * `actionType`; the worker adds it back and parses the whole with `VoiceCommandSpoken`, and the
 * BOS parses it again. These are instructions to the model, never shown or spoken.
 */
export const VOICE_COMMAND_TOOLS: Readonly<
  Record<VoiceCommandActionType, { name: string; description: string }>
> = {
  'crm.task.create': {
    name: 'create_task',
    description:
      'Set up a callback or a follow-up on one lead, for one person, at a day and time in India. ' +
      'Use only what the person said. The screen then asks them to confirm it; nothing is done ' +
      'until they tap Confirm.',
  },
  'crm.opportunity.assign': {
    name: 'assign_lead',
    description:
      'Give one lead to one person. Use only what the person said. The screen then asks them to ' +
      'confirm it; nothing is done until they tap Confirm.',
  },
};

/** What each field of a spoken form means, for the model. */
const FIELD_DESCRIPTIONS: Readonly<Record<string, string>> = {
  lead:
    'The lead as the person said it: the customer name, the village, or the last digits of the ' +
    'phone, in Roman script.',
  person:
    'The person the work is for, by name as said without words of respect (ji, sahab, bhai, sir, ' +
    'madam), or "self" for the speaker.',
  kind: 'callback or follow_up.',
  date: 'The day in India, YYYY-MM-DD.',
  time: 'The time in India, HH:MM on the 24-hour clock.',
  title: 'A few words on what the task is about, only if the person said them.',
};

/** The keys a strict tool schema keeps; length and pattern checks stay in the contract's parse. */
const TOOL_SCHEMA_KEYS = new Set([
  'type',
  'properties',
  'required',
  'additionalProperties',
  'enum',
]);

function toolSchemaOf(node: unknown): unknown {
  if (typeof node !== 'object' || node === null || Array.isArray(node)) return node;
  const record = node as Record<string, unknown>;
  // `self` or a name: a string either way.
  if (Array.isArray(record.anyOf)) return { type: 'string' };
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (!TOOL_SCHEMA_KEYS.has(key)) continue;
    out[key] =
      key === 'properties'
        ? Object.fromEntries(
            Object.entries(value as Record<string, unknown>).map(([name, child]) => [
              name,
              {
                ...(toolSchemaOf(child) as Record<string, unknown>),
                ...(FIELD_DESCRIPTIONS[name] === undefined
                  ? {}
                  : { description: FIELD_DESCRIPTIONS[name] }),
              },
            ]),
          )
        : value;
  }
  return out;
}

/** The strict JSON schema of a tool's input: the spoken form, without its action type. */
export function voiceCommandToolSchema(
  actionType: VoiceCommandActionType,
): Record<string, unknown> {
  const form =
    actionType === 'crm.task.create'
      ? VoiceSpokenTask.omit({ actionType: true })
      : VoiceSpokenAssignment.omit({ actionType: true });
  return toolSchemaOf(z.toJSONSchema(form, { io: 'input' })) as Record<string, unknown>;
}

/**
 * A tool call as a spoken form, or undefined when the tool is not offered or its input fails the
 * contract (an extra field, an id, an amount, words outside Roman script): nothing is filed then.
 */
export function voiceCommandFromTool(
  offered: readonly VoiceCommandActionType[],
  name: string,
  input: unknown,
): VoiceCommandSpoken | undefined {
  const actionType = offered.find((t) => VOICE_COMMAND_TOOLS[t].name === name);
  if (actionType === undefined || typeof input !== 'object' || input === null) return undefined;
  if (Array.isArray(input) || 'actionType' in input) return undefined;
  const parsed = VoiceCommandSpoken.safeParse({ ...input, actionType });
  return parsed.success ? parsed.data : undefined;
}

/** `POST /api/v1/voice/command` (the voice token): one spoken request, filed as proposals. */
export const VoiceCommandRequest = VoiceCommandSpoken;
export type VoiceCommandRequest = z.infer<typeof VoiceCommandRequest>;

/** `voice.command.propose` (`voice.use`, the person's own voice session only). */
export const ProposeVoiceCommandInput = VoiceCommandSpoken;
export type ProposeVoiceCommandInput = z.infer<typeof ProposeVoiceCommandInput>;

/**
 * What filing a request came to: `filed` (one proposal per reading, under one group),
 * `not_found` (no reading: `missing` names the lead or the person) or `too_many` (more readings
 * than are offered as a choice). `choices` is the number of readings. Never a name or a record.
 */
export const VOICE_COMMAND_OUTCOMES = ['filed', 'not_found', 'too_many'] as const;
export const VoiceCommandProposalDto = z
  .object({
    outcome: z.enum(VOICE_COMMAND_OUTCOMES),
    groupId: IdSchema.optional(),
    missing: z.enum(['lead', 'person']).optional(),
    choices: z.number().int().min(0).max(1_000),
  })
  .strict();
export type VoiceCommandProposalDto = z.infer<typeof VoiceCommandProposalDto>;

/** `voice.command.confirm`: one reading of a group runs, as the person who taps Confirm. */
export const ConfirmVoiceCommandInput = z.object({ commandId: IdSchema }).strict();
export type ConfirmVoiceCommandInput = z.infer<typeof ConfirmVoiceCommandInput>;

/** `voice.command.discard`: every open reading of a group is put aside; nothing runs. */
export const DiscardVoiceCommandInput = z.object({ groupId: IdSchema }).strict();
export type DiscardVoiceCommandInput = z.infer<typeof DiscardVoiceCommandInput>;

/**
 * A decision on a `/voice` card (the server actions): the proposal or the group, and the companies
 * of the group's proposals, which the request then covers.
 */
export const VoiceCommandDecisionInput = z
  .object({ id: IdSchema, entityIds: z.array(EntityIdSchema).min(1).max(32) })
  .strict();
export type VoiceCommandDecisionInput = z.infer<typeof VoiceCommandDecisionInput>;

/** A decision on a group: the reading confirmed (none for a discard) and how many were put aside. */
export const VoiceCommandDecisionDto = z
  .object({
    groupId: IdSchema,
    confirmedId: IdSchema.nullable(),
    discarded: z.number().int().min(0).max(1_000),
  })
  .strict();
export type VoiceCommandDecisionDto = z.infer<typeof VoiceCommandDecisionDto>;

/**
 * `listVoiceCommands`: one group's readings, or with no group the person's open proposals of the
 * last minutes (`AGENT_DEFAULTS.voice.command.confirmMinutes`), a lately expired one included so
 * the card can say so.
 */
export const ListVoiceCommandsInput = z.object({ groupId: IdSchema.optional() }).strict();
export type ListVoiceCommandsInput = z.infer<typeof ListVoiceCommandsInput>;

/**
 * A proposal as its card shows it, with the names read under the viewer when the card renders.
 * A name the viewer can no longer read is null; the card then says the record is not available.
 */
export const VoiceCommandDto = z
  .object({
    id: IdSchema,
    groupId: IdSchema,
    entityId: EntityIdSchema,
    actionType: VoiceCommandActionTypeSchema,
    state: VoiceCommandStateSchema,
    /** Past its time to confirm while still proposed: it can no longer be confirmed. */
    expired: z.boolean(),
    expiresAt: z.iso.datetime(),
    createdAt: z.iso.datetime(),
    opportunityId: IdSchema,
    customerName: z.string().nullable(),
    village: z.string().nullable(),
    /** The person the work is for; the speaker themselves when `forSelf`. */
    personName: z.string().nullable(),
    forSelf: z.boolean(),
    taskKind: z.enum(VOICE_TASK_KINDS).nullable(),
    dueAt: z.iso.datetime().nullable(),
    title: z.string().nullable(),
  })
  .strict();
export type VoiceCommandDto = z.infer<typeof VoiceCommandDto>;
