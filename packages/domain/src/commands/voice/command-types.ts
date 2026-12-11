import {
  VOICE_DROPPED_PERMISSIONS,
  hasGrant,
  VOICE_COMMAND_ACTION_TYPES,
  type PermissionGrant,
  type PermissionKey,
  type VoiceCommandActionType,
  type VoiceCommandSpoken,
} from '@shakti/contracts';
import { actionTypeOf, type AgentActionType } from '../../ai/action-types';
import type { Requirement } from '../../command/define-command';

// VC1 Voice Command mode (docs/03-roadmap-appendix/phase6.md §5): the action types a spoken
// request may become. Each names an agent action type (`AGENT_ACTION_TYPES`), whose command and
// requirements it takes from there, and adds how its spoken form becomes the command's input once
// the BOS has found the lead and the person. A voice proposal is not an agent's: it has no
// autonomy, never counts in an agent's figures, and runs only when its person confirms it.

/** What the BOS found for one reading of a request. */
export interface VoiceReading {
  lead: { id: string; entityId: number };
  /** The person the work is for: the speaker themselves, or someone found by name. */
  person: { self: true } | { self: false; id: string };
  /** For a task: when it is due, from the spoken day and time in India. */
  dueAt?: Date;
}

export interface VoiceCommandType {
  name: VoiceCommandActionType;
  /** The agent action type it is: the command it runs and the permissions it needs. */
  action: AgentActionType;
  /** Whether the spoken form names a day and time. */
  timed: boolean;
  /** The command's input for one reading; the command's input schema checks it again. */
  input: (spoken: VoiceCommandSpoken, reading: VoiceReading, speakerId: string) => unknown;
}

function typeOf(
  name: VoiceCommandActionType,
  timed: boolean,
  input: VoiceCommandType['input'],
): VoiceCommandType {
  return { name, action: actionTypeOf(name), timed, input };
}

/** The offered types, one entry each; a later slice's action type is one more entry. */
export const VOICE_COMMAND_TYPES: Readonly<Record<VoiceCommandActionType, VoiceCommandType>> = {
  // A callback or follow-up on a lead, for the speaker (left out, so it is their own task) or a
  // colleague, at the day and time they said.
  'crm.task.create': typeOf('crm.task.create', true, (spoken, reading) => {
    if (spoken.actionType !== 'crm.task.create' || reading.dueAt === undefined) return undefined;
    return {
      entityId: reading.lead.entityId,
      opportunityId: reading.lead.id,
      kind: spoken.kind,
      dueAt: reading.dueAt.toISOString(),
      ...(reading.person.self ? {} : { assigneeId: reading.person.id }),
      ...(spoken.title === undefined ? {} : { title: spoken.title }),
    };
  }),
  // A lead given to a person, the speaker included.
  'crm.opportunity.assign': typeOf('crm.opportunity.assign', false, (spoken, reading, speaker) => {
    if (spoken.actionType !== 'crm.opportunity.assign') return undefined;
    return {
      entityId: reading.lead.entityId,
      opportunityId: reading.lead.id,
      ownerId: reading.person.self ? speaker : reading.person.id,
    };
  }),
};

/** The offered type of a stored or spoken name, or undefined for any other. */
export function voiceCommandTypeOf(name: string): VoiceCommandType | undefined {
  return (VOICE_COMMAND_ACTION_TYPES as readonly string[]).includes(name)
    ? VOICE_COMMAND_TYPES[name as VoiceCommandActionType]
    : undefined;
}

/** The grants a voice session acts with: the person's own, never a cost or pay grant. */
function voiceGrants(grants: readonly PermissionGrant[]): PermissionGrant[] {
  const dropped: readonly PermissionKey[] = VOICE_DROPPED_PERMISSIONS;
  return grants.filter((g) => !dropped.includes(g.key));
}

/** Whether the grants hold every requirement of the type. */
export function holdsVoiceCommandType(
  grants: readonly PermissionGrant[],
  type: VoiceCommandType,
): boolean {
  const held = voiceGrants(grants);
  return type.action.requirements.every((r: Requirement) =>
    hasGrant(held, r.permission, r.minScope),
  );
}

/**
 * The types a Command session offers a person: those whose requirements their voice principal
 * holds (their own grants without the cost and pay grants), in the list's order.
 */
export function voiceCommandTypesFor(grants: readonly PermissionGrant[]): VoiceCommandActionType[] {
  return VOICE_COMMAND_ACTION_TYPES.filter((name) =>
    holdsVoiceCommandType(grants, VOICE_COMMAND_TYPES[name]),
  );
}

/**
 * The words of respect said with a name ("Suresh ji", "Sharma sahab"), which are not part of it:
 * a name heard with one still answers to the name.
 */
const HONORIFICS: ReadonlySet<string> = new Set(['ji', 'sahab', 'bhai', 'sir', 'madam']);

/**
 * Letters and digits in lower case, accents and words of respect dropped: how two spellings of a
 * name compare.
 */
function words(text: string): string[] {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w !== '' && !HONORIFICS.has(w));
}

/**
 * Whether a person's name answers to what was heard: every word heard is one of the name's
 * words, or (three letters or more) the start of one, so "Suresh", "Suresh ji" and "Suresh Kum"
 * find "Suresh Kumar", and "Su", "ji" alone or "Ramesh" do not.
 */
export function nameAnswers(heard: string, name: string): boolean {
  const said = words(heard);
  const has = words(name);
  return (
    said.length > 0 &&
    said.every((w) => has.some((n) => n === w || (w.length >= 3 && n.startsWith(w))))
  );
}

/** The minutes India is ahead of UTC. */
const IST_MINUTES = 330;

/**
 * The instant of a day and time in India (`YYYY-MM-DD`, `HH:MM`), or undefined for a day the
 * calendar does not have (the 30th of February).
 */
export function indiaInstant(date: string, time: string): Date | undefined {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const clock = /^(\d{2}):(\d{2})$/.exec(time);
  if (day === null || clock === null) return undefined;
  const [y, m, d] = [Number(day[1]), Number(day[2]), Number(day[3])];
  const utc = Date.UTC(y, m - 1, d, Number(clock[1]), Number(clock[2]));
  const check = new Date(utc);
  if (check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return undefined;
  return new Date(utc - IST_MINUTES * 60_000);
}
