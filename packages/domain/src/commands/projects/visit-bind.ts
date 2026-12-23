import { BindVisitOfferInput, VisitOfferBoundDto } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { requireBoundThread } from './visit-shared';

/**
 * `projects.visit.bind` (J9, docs/03-roadmap-appendix/phase4.md §8.2, the review's finding 1): the
 * WhatsApp Concierge's run binds the offer its tool made to the reply that carries the offer's
 * times, the reply's agent action, once the run recorded it under the Concierge's autonomy (in
 * Shadow, recorded and never sent; under Suggest or Needs approval, sent only when a person
 * approves it). `app.visit_offer_choose()` then accepts a pick only once that very reply was sent
 * to the customer. A pick is bound the same way to the reply that gives thanks for it
 * (`app.visit_pick_bind()`), so neither reply is sent once the project has ended
 * (`refuseReplyOfEndedProject()`). Only the Concierge's own reply on the chat its run is bound to,
 * once; the Concierge's alone.
 */
export const bindVisitOffer = defineCommand({
  name: 'projects.visit.bind',
  permission: 'projects.visit.propose',
  minScope: 'own',
  input: BindVisitOfferInput,
  output: VisitOfferBoundDto,
  auditFields: [],
  auditWhen: 'changed',
  constraintReasons: { visit_offer_missing: 'visit_offer_missing' },
  async handler(ctx, input) {
    await requireBoundThread(ctx, input.entityId, input.threadId);
    const [row] = (await ctx.tx.execute(
      'batchId' in input
        ? sql`select app.visit_offer_bind(${input.batchId}::uuid, ${input.actionId}::uuid) as bound`
        : sql`select app.visit_pick_bind(${input.slotId}::uuid, ${input.actionId}::uuid) as bound`,
    )) as unknown as { bound: number }[];
    const bound = row?.bound ?? 0;
    if (bound > 0) {
      ctx.audit({
        aggregateType: 'batchId' in input ? 'visit_offer' : 'schedule_slot',
        aggregateId: 'batchId' in input ? input.batchId : input.slotId,
        entityId: input.entityId,
        after: { actionId: input.actionId },
      });
    }
    return { actionId: input.actionId, bound };
  },
});
