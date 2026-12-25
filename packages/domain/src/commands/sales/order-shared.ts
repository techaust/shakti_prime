import { AccountTypeSchema, DomainError, type AccountType } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';

export type SalesOrderRow = typeof schema.salesOrders.$inferSelect;

/**
 * What decides a dealer's credit in one company takes turns here, to the end of the transaction: a
 * second confirmation reads the first's order as confirmed, a release reads the confirmations before
 * it, and both read the terms and the dues Accounts were entering, or are done before they count.
 * Taken after the order's own lock.
 */
export async function lockDealerCredit(
  ctx: Pick<CommandContext, 'tx'>,
  entityId: number,
  accountId: string,
): Promise<void> {
  await ctx.tx.execute(
    sql`select pg_advisory_xact_lock(
          pg_catalog.hashtextextended('dealer-credit:' || ${entityId}::text || ':' || ${accountId}::text, 0))`,
  );
}

/**
 * The order row a change starts from, locked for this transaction, as the caller reads it, with
 * the customer's type it was made for (`account_type`, DOM-1): the credit check and the order
 * machine read that, never the customer's type now, which a later change cannot then move.
 * `order_missing` when the caller cannot read it or it is of another company.
 */
export async function lockSalesOrder(
  ctx: CommandContext,
  entityId: number,
  orderId: string,
): Promise<{ row: SalesOrderRow; accountType: AccountType }> {
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
  const so = schema.salesOrders;
  const [row] = await ctx.tx
    .select()
    .from(so)
    .where(and(eq(so.id, orderId), eq(so.entityId, entityId)))
    .for('update')
    .limit(1);
  if (!row) {
    throw new DomainError('not_found', `order ${orderId} is not visible`, {
      reason: 'order_missing',
    });
  }
  return { row, accountType: AccountTypeSchema.parse(row.accountType) };
}

/** The one write of a move: the update policy holds the caller to their scope over the order. */
export async function writeSalesOrder(
  ctx: CommandContext,
  row: SalesOrderRow,
  change: Partial<
    Pick<
      SalesOrderRow,
      | 'state'
      | 'stateChangedAt'
      | 'confirmedAt'
      | 'confirmedBy'
      | 'creditHeldAt'
      | 'creditHoldReason'
      | 'creditHoldJson'
      | 'creditReleaseBy'
      | 'creditReleaseReason'
      | 'creditReleasedAt'
      | 'cancelReason'
    >
  >,
): Promise<void> {
  const so = schema.salesOrders;
  const updated = await ctx.tx
    .update(so)
    .set({ ...change, updatedBy: ctx.principal.id })
    .where(eq(so.id, row.id))
    .returning({ id: so.id });
  if (updated.length === 0) {
    throw new DomainError('forbidden', `order ${row.id} is outside the caller's scope`);
  }
}
