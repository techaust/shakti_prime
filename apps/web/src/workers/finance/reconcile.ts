import type { DeliveredEvent } from '@shakti/contracts';
import { executeCommand, reconcileVouchers } from '@shakti/domain';
import type { EventHandlerContext } from '../events/registry';

/** The most calls one delivery makes; the rest wait for the next delivery or batch. */
const MAX_ROUNDS = 20;

/**
 * `tally.batch.ingested` and `tally.vouchers.tombstoned` (TC3, docs/03-roadmap-appendix/phase5.md
 * §7.1): the company's waiting Tally vouchers reconciled as `system:workers`, a batch per
 * transaction, until none waits. Each call takes only vouchers still waiting, so a repeated
 * delivery, or one beside another of the same company, changes nothing twice.
 */
export async function handleTallyVouchers(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
): Promise<void> {
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const outcome = await executeCommand(
      ctx.principal,
      { entityIds: [event.entityId], requestId: ctx.requestId },
      reconcileVouchers,
      { entityId: event.entityId },
    );
    if (!outcome.more) return;
  }
}
