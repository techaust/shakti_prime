import { DomainError, hasGrant, type Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { checkPermission, checkPerson } from '../../command/run-command';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * Who the views of `/orders` and of one order answer: a person who reads leads, or their own or
 * their team's customers. Whoever reads every customer and no lead, as the Inventory Manager does,
 * reads no order's amounts and is refused here: they open an order without its prices by a read of
 * its own.
 */
export function checkOrderReader(principal: Principal, query: string): void {
  checkPerson(principal, query);
  if (hasGrant(principal.permissions, 'crm.lead.read', 'own')) return;
  checkPermission(principal, 'crm.account.read', 'own');
  if (hasGrant(principal.permissions, 'crm.account.read', 'entity')) {
    checkPermission(principal, 'crm.lead.read', 'own');
  }
}

/**
 * The check of the definers of an order without its prices, asked first so that a caller without it
 * is refused as `forbidden`: a person who dispatches for the company, and a company of the request.
 */
export function checkDispatcher(
  ctx: Pick<Ctx, 'principal' | 'entityIds'>,
  query: string,
  entityId?: number,
): void {
  checkPerson(ctx.principal, query);
  checkPermission(ctx.principal, 'inventory.dispatch.write', 'entity');
  if (entityId !== undefined && !ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

/** An order that is not there, or that the caller may not know is. */
export const orderMissing = (orderId: string): DomainError =>
  new DomainError('not_found', `order ${orderId} is not visible`, { reason: 'order_missing' });

/** The order is of a company of the request and the caller reads it (row security), else refused. */
export async function requireOrder(
  ctx: Ctx,
  input: { entityId: number; orderId: string },
): Promise<void> {
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const rows = (await ctx.tx.execute(sql`
    select 1 from sales_orders
     where id = ${input.orderId} and entity_id = ${input.entityId}`)) as unknown as unknown[];
  if (rows.length === 0) {
    throw orderMissing(input.orderId);
  }
}
