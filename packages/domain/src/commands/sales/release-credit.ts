import { OrderCreditAsRead, ReleaseCreditInput, SalesOrderDto } from '@shakti/contracts';
import { z } from 'zod';
import { assertAsRead } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { readSalesOrder, salesOrderRecordOf } from '../../queries/sales/order-dto';
import { creditCheck, creditStanding } from '../../sales/credit-check';
import { creditFactsOf, mayReadOrderCredit } from '../../sales/credit-facts';
import { ORDER_AUDIT_FIELDS } from '../../sales/save-order';
import { transition } from '../../state-machines/define-machine';
import { salesOrderMachine } from '../../state-machines/machines/sales-order';
import { lockDealerCredit, lockSalesOrder, writeSalesOrder } from './order-shared';

/**
 * Holds a release to the credit its page showed, worked out again as the confirmation would: what
 * the dealer owes may have grown since, or been paid. Nobody is named, since the figure is made of
 * the dealer's terms, what they owe and their other orders. Who may not read the dealer's credit
 * had no such page: what it sent is refused as another page's, and they are told nothing of it.
 */
async function assertCreditAsRead(
  ctx: CommandContext,
  { row, accountType }: Awaited<ReturnType<typeof lockSalesOrder>>,
  seen: z.input<typeof OrderCreditAsRead>,
): Promise<void> {
  if (!(await mayReadOrderCredit(ctx.tx, row.id))) {
    await assertAsRead(ctx, { seen: {}, now: {}, dto: z.object({}), by: {} });
    return;
  }
  await lockDealerCredit(ctx, row.entityId, row.accountId);
  const facts = await creditFactsOf(ctx.tx, row, accountType);
  const check = creditCheck(facts, null, ctx.now);
  await assertAsRead(ctx, {
    seen,
    now: {
      hold: check.blocked ? check.failure.reason : null,
      limit: facts.creditLimit,
      creditDays: facts.creditDays,
      exposure: creditStanding(facts, facts.orderValue, ctx.now).exposure,
      oldestInvoiceNo: facts.oldestUnpaidInvoiceNo,
    },
    dto: OrderCreditAsRead,
    by: {},
  });
}

/**
 * `sales.credit.release` (docs/03-roadmap-appendix/phase1.md §8.3, PRD SAL-07): the Executive releases the
 * credit hold of a draft order, with a reason, in their own name (audited; a trigger refuses any
 * other request that sets the release). The hold is cleared and the next confirmation passes the
 * credit check once, so the page sends the credit it showed (`seen`): a dealer who owes more by then
 * is told first. Held by no agent (SECURITY §3.3), and people only besides.
 */
export const releaseCredit = defineCommand({
  name: 'sales.credit.release',
  permission: 'sales.credit.release',
  minScope: 'all',
  peopleOnly: true,
  input: ReleaseCreditInput,
  output: SalesOrderDto,
  auditFields: [...ORDER_AUDIT_FIELDS],
  async handler(ctx, input) {
    const locked = await lockSalesOrder(ctx, input.entityId, input.orderId);
    const { row, accountType } = locked;
    if (input.seen !== undefined) await assertCreditAsRead(ctx, locked, input.seen);
    transition(salesOrderMachine, salesOrderRecordOf(row, accountType), 'credit.release', {
      actor: { kind: 'principal', principal: ctx.principal },
      now: ctx.now,
      params: { reason: input.reason },
    });
    await writeSalesOrder(ctx, row, {
      creditHeldAt: null,
      creditHoldReason: null,
      creditHoldJson: null,
      creditReleaseBy: ctx.principal.id,
      creditReleaseReason: input.reason,
      creditReleasedAt: ctx.now,
    });
    ctx.audit({
      aggregateType: 'sales_order',
      aggregateId: row.id,
      entityId: row.entityId,
      before: {
        creditHoldReason: row.creditHoldReason,
        creditReleaseReason: row.creditReleaseReason,
      },
      after: { creditHoldReason: null, creditReleaseReason: input.reason },
    });
    ctx.emit({
      type: 'sales.order.credit_released',
      entityId: row.entityId,
      aggregateType: 'sales_order',
      aggregateId: row.id,
      payload: { accountId: row.accountId },
    });
    return readSalesOrder(ctx, row.entityId, row.id);
  },
});
