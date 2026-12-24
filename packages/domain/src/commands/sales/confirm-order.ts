import { ConfirmSalesOrderDto, SalesOrderRefInput } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { eq, sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { readSalesOrder, salesOrderRecordOf } from '../../queries/sales/order-dto';
import { accrueCommission } from '../../sales/commission-accrual';
import { creditCheck } from '../../sales/credit-check';
import { creditFactsOf } from '../../sales/credit-facts';
import { ORDER_AUDIT_FIELDS } from '../../sales/save-order';
import { transition } from '../../state-machines/define-machine';
import { reservationMachine } from '../../state-machines/machines/reservation';
import { salesOrderMachine } from '../../state-machines/machines/sales-order';
import { reserveOrder } from '../../stock/reserve';
import { reopenOpportunity } from '../crm/reopen-opportunity';
import { winOpportunity } from '../crm/win-opportunity';
import { lockSalesOrder, writeSalesOrder, type SalesOrderRow } from './order-shared';

/**
 * Two confirmations of one dealer's orders in one company queue here, so the second reads the
 * first's order as confirmed: the lock is held to the end of the transaction.
 */
async function lockDealerCredit(ctx: CommandContext, row: SalesOrderRow): Promise<void> {
  await ctx.tx.execute(
    sql`select pg_advisory_xact_lock(
          pg_catalog.hashtextextended('dealer-credit:' || ${row.entityId}::text || ':' || ${row.accountId}::text, 0))`,
  );
}

/**
 * The lead of a confirmed order is won (`crm.opportunity.win`, which ends its open callbacks and
 * nurture calls); a lead in nurture is opened again first. A lead already won stays won, and a
 * lost lead is left as it is: reopening it is a person's decision.
 */
async function winLead(ctx: CommandContext, row: SalesOrderRow): Promise<void> {
  if (row.opportunityId === null) return;
  const o = schema.opportunities;
  const [lead] = await ctx.tx
    .select({ state: o.state })
    .from(o)
    .where(eq(o.id, row.opportunityId))
    .limit(1);
  const ref = { entityId: row.entityId, opportunityId: row.opportunityId };
  if (lead?.state === 'nurture') await ctx.run(reopenOpportunity, ref);
  if (lead?.state === 'open' || lead?.state === 'nurture') await ctx.run(winOpportunity, ref);
}

/**
 * `sales.order.confirm` (docs/03-roadmap-appendix/phase1.md §8.3, PRD SAL-06, SAL-07): confirms a draft order
 * after the dealer credit check (`creditCheck()`, SALE-5: the dealer's outstanding, the confirmed
 * orders not yet in it and this order against the limit, and the age of the oldest unpaid invoice
 * against the credit days). A block is not a refusal: the order stays a draft, held for credit with the
 * rule and the facts its sentence names (committed), the command answers `held`, and
 * `sales.order.credit_held` lets the Executive and the person who made the order know. An
 * Executive's release lets the next confirmation pass the block once. A customer who is not a
 * dealer passes. Confirming an order of a lead wins the lead and records its referral partner's
 * commission, and reserves each line's free stock, what is short becoming a backorder (H2,
 * `app.reserve_order()`). People only.
 */
export const confirmSalesOrder = defineCommand({
  name: 'sales.order.confirm',
  permission: 'sales.order.confirm',
  minScope: 'own',
  peopleOnly: true,
  input: SalesOrderRefInput,
  output: ConfirmSalesOrderDto,
  auditFields: [...ORDER_AUDIT_FIELDS, 'commissionBasis', 'commissionAmount'],
  async handler(ctx, input) {
    const { row, accountType } = await lockSalesOrder(ctx, input.entityId, input.orderId);
    if (accountType === 'dealer') await lockDealerCredit(ctx, row);
    const credit = await creditFactsOf(ctx.tx, row, accountType);
    const record = { ...salesOrderRecordOf(row, accountType), credit };
    const actor = { kind: 'principal' as const, principal: ctx.principal };
    const check = creditCheck(credit, record.creditRelease, ctx.now);

    if (check.blocked) {
      transition(salesOrderMachine, record, 'credit.hold', { actor, now: ctx.now, params: {} });
      const reason = check.failure.reason;
      await writeSalesOrder(ctx, row, {
        creditHeldAt: ctx.now,
        creditHoldReason: reason,
        creditHoldJson: check.failure.details ?? {},
      });
      ctx.audit({
        aggregateType: 'sales_order',
        aggregateId: row.id,
        entityId: row.entityId,
        before: { orderState: row.state, creditHoldReason: row.creditHoldReason },
        after: { orderState: row.state, creditHoldReason: reason },
      });
      // Told once: pressing Confirm again on an order already held for the same rule sends nothing.
      if (row.creditHeldAt === null || row.creditHoldReason !== reason) {
        ctx.emit({
          type: 'sales.order.credit_held',
          entityId: row.entityId,
          aggregateType: 'sales_order',
          aggregateId: row.id,
          payload: { accountId: row.accountId, createdBy: row.createdBy, reason },
        });
      }
      return { outcome: 'held' as const, order: await readSalesOrder(ctx, row.entityId, row.id) };
    }

    const confirmed = transition(salesOrderMachine, record, 'confirm', {
      actor,
      now: ctx.now,
      params: {},
    });
    await writeSalesOrder(ctx, row, {
      state: confirmed.to,
      stateChangedAt: ctx.now,
      confirmedAt: ctx.now,
      confirmedBy: ctx.principal.id,
      creditHeldAt: null,
      creditHoldReason: null,
      creditHoldJson: null,
    });
    ctx.audit({
      aggregateType: 'sales_order',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { orderState: row.state, creditHoldReason: row.creditHoldReason },
      after: { orderState: confirmed.to, creditHoldReason: null, released: check.released },
    });
    ctx.emit({
      type: 'sales.order.confirmed',
      entityId: row.entityId,
      aggregateType: 'sales_order',
      aggregateId: row.id,
      payload: {
        accountId: row.accountId,
        opportunityId: row.opportunityId,
        released: check.released,
      },
    });
    // H2: each line's free stock is reserved at once, what is short backordered (question 3 (a),
    // the machine's `request_reservations`). Nothing of it reaches the answer or the audit row:
    // the person confirming may hold only `sales.quote.create`, and sees a line's status alone.
    transition(reservationMachine, { state: null, extendedAt: null }, 'reserve', {
      actor,
      now: ctx.now,
      params: {},
    });
    await reserveOrder(ctx.tx, row.id, ctx.now);
    await winLead(ctx, row);
    await accrueCommission(ctx, row);
    return {
      outcome: 'confirmed' as const,
      order: await readSalesOrder(ctx, row.entityId, row.id),
    };
  },
});
