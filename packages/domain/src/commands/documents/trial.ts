import { DocumentSettingsDto, SetDocumentTrialInput } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { eq } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { requireEntity } from '../crm/opportunity-shared';

/**
 * `documents.trial.set` (an Executive: `documents.write` for every company): switches the
 * company's trial on or off (docs/03-roadmap-appendix/phase4.md §2 question 9, PROJ-3). In the
 * trial every document a customer sends on WhatsApp waits for a person, whatever the classifier
 * answers; the workshop's two weeks start at go-live, and the Executive switches it off after them.
 * A company with no setting is in the trial.
 */
export const setDocumentTrial = defineCommand({
  name: 'documents.trial.set',
  permission: 'documents.write',
  minScope: 'all',
  peopleOnly: true,
  input: SetDocumentTrialInput,
  output: DocumentSettingsDto,
  auditFields: ['documentTrial'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const s = schema.documentSettings;
    const [before] = await ctx.tx
      .select({ trial: s.trial })
      .from(s)
      .where(eq(s.entityId, input.entityId))
      .limit(1)
      .for('update');
    await ctx.tx
      .insert(s)
      .values({ entityId: input.entityId, trial: input.trial, updatedBy: ctx.principal.id })
      .onConflictDoUpdate({
        target: s.entityId,
        set: { trial: input.trial, updatedBy: ctx.principal.id },
      });
    ctx.audit({
      aggregateType: 'document_settings',
      aggregateId: String(input.entityId),
      entityId: input.entityId,
      before: { documentTrial: before?.trial ?? true },
      after: { documentTrial: input.trial },
    });
    return { entityId: input.entityId, trial: input.trial };
  },
});
