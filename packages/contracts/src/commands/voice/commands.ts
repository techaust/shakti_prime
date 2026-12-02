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
