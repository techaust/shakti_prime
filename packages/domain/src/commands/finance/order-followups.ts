import {
  OrderRefInput,
  PROFORMA_PDF_CANCELLED,
  SettleCancelledOrderOutcome,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { defineCommand } from '../../command/define-command';
import { transition, type Actor } from '../../state-machines/define-machine';
import { paymentMilestoneMachine } from '../../state-machines/machines/payment-milestone';
import { proformaMachine } from '../../state-machines/machines/proforma';
import { requireEntity } from '../crm/opportunity-shared';

/** What `app.cancel_order_finance()` answers for a cancelled order of the request. */
const CancelledFinance = z
  .object({
    entityId: z.number().int(),
    proformaId: z.string().nullable(),
    milestones: z.number().int().min(0),
  })
  .nullable();

/**
 * `finance.order.settle_cancelled` (docs/03-roadmap-appendix/phase5.md §6.1, the review of
 * 27-11-2026, finding 6): the platform, on `sales.order.cancelled`, cancels the order's live
 * proforma with the order's own reason and its payments still waiting for money, through
 * `app.cancel_order_finance()`; the proforma is printed again with "Cancelled" across it. A
 * delivery repeated, or for an order with neither, changes nothing and leaves no audit row.
 */
export const settleCancelledOrder = defineCommand({
  name: 'finance.order.settle_cancelled',
  permission: 'finance.milestones.process',
  minScope: 'entity',
  input: OrderRefInput,
  output: SettleCancelledOrderOutcome,
  auditFields: ['state', 'cancelReason', 'milestonesCancelled'],
  auditWhen: 'changed',
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const actor: Actor = { kind: 'system', job: 'finance.order.settle_cancelled' };
    const [row] = (await ctx.tx.execute(
      sql`select app.cancel_order_finance(${input.orderId}::uuid) as done`,
    )) as unknown as { done: unknown }[];
    const done = CancelledFinance.parse(row?.done ?? null);
    if (done === null) return { proformaId: null, milestones: 0 };
    if (done.proformaId !== null) {
      // The definer moved an issued proforma; the machine allows the platform that move.
      transition(proformaMachine, { state: 'issued', orderState: 'cancelled' }, 'cancel', {
        actor,
        now: ctx.now,
        params: { reason: 'order cancelled' },
      });
      ctx.audit({
        aggregateType: 'proforma',
        aggregateId: done.proformaId,
        entityId: done.entityId,
        before: { state: 'issued' },
        after: { state: 'cancelled' },
      });
      ctx.emit({
        type: 'finance.proforma.cancelled',
        entityId: done.entityId,
        aggregateType: 'proforma',
        aggregateId: done.proformaId,
        payload: { orderId: input.orderId },
      });
      ctx.emit({
        type: 'print.document.requested',
        entityId: done.entityId,
        aggregateType: 'proforma',
        aggregateId: done.proformaId,
        payload: {
          documentType: 'proforma',
          documentId: done.proformaId,
          version: PROFORMA_PDF_CANCELLED,
        },
      });
    }
    if (done.milestones > 0) {
      transition(
        paymentMilestoneMachine,
        { state: 'pending', ruleMet: false, loanGate: 'none' },
        'cancel',
        { actor, now: ctx.now, params: {} },
      );
      ctx.audit({
        aggregateType: 'sales_order',
        aggregateId: input.orderId,
        entityId: done.entityId,
        after: { milestonesCancelled: done.milestones },
      });
    }
    return { proformaId: done.proformaId, milestones: done.milestones };
  },
});
