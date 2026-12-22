import { DomainError, FeedbackSubmittedDto, newId, SubmitFeedbackInput } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { istDayStart } from '../../numbering/financial-year';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { requireEntity } from '../crm/opportunity-shared';

/**
 * `help.feedback.submit` (HP1, docs/03-roadmap-appendix/phase7.md §4): what a person wrote about a
 * screen from its help panel, kept in the company they work in. Any signed-in person may send it
 * (`profile.write`, which every staff role holds at own scope); an agent never does. At most
 * `WORKSHOP_DEFAULTS.help.feedbackPerDay` a person a day in India (`feedback_daily_limit`), so a
 * stuck form cannot fill the Executives' notifications. `help.feedback.submitted` brings the
 * notify worker, which tells the company's Executives (the holders of `help.feedback.read`).
 * The audit row, its input as well as its change, records the screen and the length, never the
 * words: the activity log is read more widely than the feedback is. No screenshot or file.
 */
export const submitFeedback = defineCommand({
  name: 'help.feedback.submit',
  permission: 'profile.write',
  minScope: 'own',
  peopleOnly: true,
  input: SubmitFeedbackInput,
  output: FeedbackSubmittedDto,
  auditFields: ['helpScreen', 'characters'],
  auditInput: ({ text, ...rest }) => ({ ...rest, characters: text.length }),
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const counted = (await ctx.tx.execute(
      sql`select app.help_feedback_sent_since(${istDayStart(ctx.now).toISOString()}::timestamptz) as sent`,
    )) as unknown as { sent: number }[];
    if ((counted[0]?.sent ?? 0) >= WORKSHOP_DEFAULTS.help.feedbackPerDay) {
      throw new DomainError('conflict', 'the daily feedback limit is reached', {
        reason: 'feedback_daily_limit',
      });
    }
    const id = newId();
    // No `returning`: the sender may not read feedback back (only its readers may).
    await ctx.tx.insert(schema.helpFeedback).values({
      id,
      entityId: input.entityId,
      authorId: ctx.principal.id,
      screen: input.screen,
      body: input.text,
      createdAt: ctx.now,
    });
    ctx.audit({
      aggregateType: 'help_feedback',
      aggregateId: id,
      entityId: input.entityId,
      before: null,
      after: { helpScreen: input.screen, characters: input.text.length },
    });
    ctx.emit({
      type: 'help.feedback.submitted',
      entityId: input.entityId,
      aggregateType: 'help_feedback',
      aggregateId: id,
      payload: { screen: input.screen, authorId: ctx.principal.id },
    });
    return { id };
  },
});
