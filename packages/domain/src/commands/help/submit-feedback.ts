import { FeedbackSubmittedDto, newId, SubmitFeedbackInput } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { defineCommand } from '../../command/define-command';
import { requireEntity } from '../crm/opportunity-shared';

/**
 * `help.feedback.submit` (HP1, docs/03-roadmap-appendix/phase7.md §4): what a person wrote about a
 * screen from its help panel, kept in the company they work in. Any signed-in person may send it
 * (`profile.write`, which every staff role holds at own scope); an agent never does.
 * `help.feedback.submitted` brings the notify worker, which tells the company's Executives (the
 * holders of `help.feedback.read`) in their notification centre. The audit row records the screen
 * and the length, not the words: the activity log is read more widely than the feedback is.
 * No screenshot or file is taken.
 */
export const submitFeedback = defineCommand({
  name: 'help.feedback.submit',
  permission: 'profile.write',
  minScope: 'own',
  peopleOnly: true,
  input: SubmitFeedbackInput,
  output: FeedbackSubmittedDto,
  auditFields: ['helpScreen', 'characters'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const id = newId();
    // No `returning`: the sender may not read feedback back (only its readers may).
    await ctx.tx.insert(schema.helpFeedback).values({
      id,
      entityId: input.entityId,
      authorId: ctx.principal.id,
      screen: input.screen,
      body: input.text,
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
