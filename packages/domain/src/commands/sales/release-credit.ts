import { CreditReleaseSeen, ReleaseCreditInput, SalesOrderDto } from '@shakti/contracts';
import { assertAsRead } from '../../command/as-read';
import { defineCommand } from '../../command/define-command';
import { toPaise } from '../../money/paise';
import { maskTypedIdentity } from '../../privacy/input-masking';
import { heldOrderCredit } from '../../queries/sales/order-credit';
import { readSalesOrder, salesOrderRecordOf } from '../../queries/sales/order-dto';
import { ORDER_AUDIT_FIELDS } from '../../sales/save-order';
import { transition } from '../../state-machines/define-machine';
import { salesOrderMachine } from '../../state-machines/machines/sales-order';
import { giveCreditDays } from './dealer-credit';
import { lockDealerCredit, lockSalesOrder, writeSalesOrder } from './order-shared';

/**
 * `sales.credit.release` (docs/03-roadmap-appendix/phase1.md §8.3, PRD SAL-07): the Executive releases the
 * credit hold of a draft order, with a reason, in their own name (audited; a trigger refuses any
 * other request that sets the release). The hold is cleared and the next confirmation passes the
 * credit check once. Held by no agent (SECURITY §3.3), and people only besides.
 *
 * What the Executive read of the dealer is what they release (`seen`): the figures are worked out
 * again under the dealer's lock, which every confirmation takes, and a larger debt, other terms or
 * another unpaid invoice refuse the press with the figures as they are now. A smaller debt asks
 * nothing more of them, so it passes.
 *
 * A dealer who has no credit days is given them with the release (`giveCreditDays()`), since the order
 * is paid that many days after each invoice.
 */
export const releaseCredit = defineCommand({
  name: 'sales.credit.release',
  permission: 'sales.credit.release',
  minScope: 'all',
  peopleOnly: true,
  input: ReleaseCreditInput,
  output: SalesOrderDto,
  auditFields: [...ORDER_AUDIT_FIELDS, 'creditLimit', 'creditDays'],
  async handler(ctx, input) {
    const { row, accountType } = await lockSalesOrder(ctx, input.entityId, input.orderId);
    transition(salesOrderMachine, salesOrderRecordOf(row, accountType), 'credit.release', {
      actor: { kind: 'principal', principal: ctx.principal },
      now: ctx.now,
      params: { reason: input.reason },
    });
    await lockDealerCredit(ctx, row.entityId, row.accountId);
    const { seen } = input;
    const { owesWithOrder, limit, creditDays, oldestInvoiceNo } = await heldOrderCredit(ctx, row);
    await assertAsRead(ctx, {
      seen,
      now: {
        owesWithOrder:
          toPaise(owesWithOrder) > toPaise(seen.owesWithOrder) ? owesWithOrder : seen.owesWithOrder,
        limit,
        creditDays,
        // As the runner masks what the page sent: a number may be as long as an Aadhaar number.
        oldestInvoiceNo: oldestInvoiceNo === null ? null : maskTypedIdentity(oldestInvoiceNo).text,
      },
      dto: CreditReleaseSeen,
      // The figures rest on many rows, some of which name nobody.
      by: {},
    });
    await giveCreditDays(ctx, row, input.creditDays);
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
