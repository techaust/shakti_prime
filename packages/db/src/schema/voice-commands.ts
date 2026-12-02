import { sql } from 'drizzle-orm';
import {
  check,
  index,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { entities } from './entities';
import { principals } from './principals';
import { voiceSessions } from './voice-sessions';

/**
 * A spoken request's proposal (VC1, docs/03-roadmap-appendix/phase6.md §5, BLUEPRINT §9.2): one
 * reading of what a person said in a Command session, as the input of an existing action type's
 * command, in the company it would run in. Several readings of one request share a `group_id`, of
 * which the person confirms one. Filed only by the person's own live Command session
 * (`voice.command.propose`), read and decided only by that person as themselves
 * (`voice.command.confirm`, `.discard`): the session never confirms one, and nothing runs until the
 * person taps Confirm, when the command runs as them. A proposal can be decided for
 * `app.voice_command_confirm_minutes()` after it is filed (`expires_at`), and only once; no sweep
 * runs, so an expired one stays `proposed` and is shown as expired. The guard trigger and the
 * column grants hold it to the `voice_command` machine; the policies are in the custom migration.
 */
export const voiceCommands = pgTable(
  'voice_commands',
  {
    id: uuid('id').primaryKey(),
    /** The company the action runs in: the lead's. */
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => voiceSessions.id),
    /** The speaker, who alone reads and decides it. */
    userId: uuid('user_id')
      .notNull()
      .references(() => principals.id),
    groupId: uuid('group_id').notNull(),
    actionType: text('action_type').notNull(),
    /** The command's own input, as the runner masked the spoken words. */
    inputJson: jsonb('input_json').notNull(),
    state: text('state').notNull().default('proposed'),
    /** Set by the guard on insert: the filing time and the minutes to confirm. */
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    /** What the confirmed command made or changed: the task, or the lead given to a person. */
    resultId: uuid('result_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'voice_commands_action_type_check',
      sql`${t.actionType} in ('crm.task.create', 'crm.opportunity.assign')`,
    ),
    check('voice_commands_state_check', sql`${t.state} in ('proposed', 'confirmed', 'discarded')`),
    check(
      'voice_commands_input_check',
      sql`jsonb_typeof(${t.inputJson}) = 'object' and pg_column_size(${t.inputJson}) <= 4000
      and ${t.inputJson} ->> 'opportunityId' is not null`,
    ),
    check('voice_commands_expires_check', sql`${t.expiresAt} > ${t.createdAt}`),
    // Decided once: a decision has its time, and only a confirmed one names what it made.
    check(
      'voice_commands_decided_check',
      sql`(${t.state} = 'proposed') = (${t.decidedAt} is null)
      and (${t.state} = 'confirmed') = (${t.resultId} is not null)`,
    ),
    // The person's open proposals, newest first (the card on a reload).
    index('voice_commands_user_state_created_idx').on(t.userId, t.state, t.createdAt.desc()),
    // A group's readings (the card after a filing, and every decision).
    index('voice_commands_group_idx').on(t.groupId),
    // One request, one action: at most one confirmed reading per group, whichever companies its
    // readings are in and whichever companies a decision's request covers.
    uniqueIndex('voice_commands_group_confirmed_idx')
      .on(t.groupId)
      .where(sql`${t.state} = 'confirmed'`),
    // The session's proposals (its foreign key).
    index('voice_commands_session_idx').on(t.sessionId),
    // The lead a proposal is about: the anonymisation removes them by it.
    index('voice_commands_opportunity_idx').on(sql`(${t.inputJson} ->> 'opportunityId')`),
  ],
);
