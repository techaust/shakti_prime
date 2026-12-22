import { VOICE_COMMAND_STATES, type VoiceCommandState } from '@shakti/contracts';
import { defineMachine, type Guard } from '../define-machine';

export type VoiceCommandEvent = 'propose' | 'confirm' | 'discard';

export interface VoiceCommandRecord {
  state: VoiceCommandState | null;
  /** Until when it may be decided; null before it is filed. */
  expiresAt: Date | null;
}

/** A proposal is decided only before it expires. */
const notExpired: Guard<VoiceCommandRecord, Record<string, never>> = {
  description: 'the proposal has not expired (`expires_at`)',
  check: (record, ctx) =>
    record.expiresAt !== null && ctx.now.getTime() < record.expiresAt.getTime()
      ? undefined
      : { code: 'conflict', reason: 'voice_command_expired' },
};

/**
 * A spoken request's proposal (VC1, docs/03-roadmap-appendix/phase6.md §5, BLUEPRINT §9.2):
 * filed by the person's own Command session, then confirmed or discarded once by the person at the
 * screen, before it expires. Nothing runs from speech alone: only the confirm runs the action
 * type's command, as the person who taps it.
 */
export const voiceCommandMachine = defineMachine<
  VoiceCommandState,
  VoiceCommandEvent,
  VoiceCommandRecord,
  Record<string, never>
>({
  name: 'voice_command',
  title: 'Voice command',
  summary:
    '`voice_commands.state`. One reading of a spoken request as an action type’s command input, filed by the speaker’s own Command session and decided only by the speaker as themselves; the guard trigger and column grants hold the table to this machine.',
  sources: [
    'docs/03-roadmap-appendix/phase6.md §5 (VC1)',
    'BLUEPRINT §9.2',
    'PRD AI-03',
    'SECURITY §3.4',
    'DATABASE §6.9',
  ],
  states: VOICE_COMMAND_STATES,
  initial: 'proposed',
  terminal: ['confirmed', 'discarded'],
  stateNotes: {
    proposed:
      'Open to a decision for `AGENT_DEFAULTS.voice.command.confirmMinutes` after filing; no sweep runs, so a proposal past that time stays proposed and is shown as expired.',
  },
  stored: { table: 'voice_commands', stateColumn: 'state', changedAtColumn: 'decided_at' },
  transitions: [
    {
      from: 'new',
      event: 'propose',
      to: 'proposed',
      permission: 'voice.use',
      scope: 'all',
      note: 'Filed by the person’s own live Command session (`voice.command.propose`), one row per reading of the request under one group, after the speaker’s own grants for the action type are checked. Nothing runs.',
    },
    {
      from: ['proposed'],
      event: 'confirm',
      to: 'confirmed',
      permission: 'voice.use',
      scope: 'all',
      guard: notExpired,
      effects: [
        {
          key: 'run_command',
          description:
            'Runs the action type’s command as the person who taps Confirm, under their own grants, in the same transaction; the group’s other readings are discarded.',
        },
      ],
      note: 'For people only, never the voice session (`voice.command.confirm`); a command that refuses rolls everything back and the proposal stays proposed.',
    },
    {
      from: ['proposed'],
      event: 'discard',
      to: 'discarded',
      permission: 'voice.use',
      scope: 'all',
      guard: notExpired,
      note: 'The whole group, by its person (`voice.command.discard`); nothing runs.',
    },
  ],
});
