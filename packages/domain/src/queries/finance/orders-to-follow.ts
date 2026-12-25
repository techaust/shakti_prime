import { ORDERS_TO_FOLLOW_PAGE, OrdersToFollowInput } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { parseQueryInput } from '../parse-input';

/**
 * The orders of a company the platform follows this morning (`finance.order.follow`), through
 * `app.orders_to_follow()` (`finance.milestones.process`, the platform alone): those with a payment
 * whose day may have come, a delivered one with its invoice matched, and an invoiced one that owes
 * nothing. By id after `afterId`, at most `ORDERS_TO_FOLLOW_PAGE`.
 */
export async function readOrdersToFollow(
  ctx: Pick<RequestContext, 'tx'>,
  raw: unknown,
): Promise<string[]> {
  const input = parseQueryInput(OrdersToFollowInput, raw, 'finance.orders_to_follow');
  const rows = (await ctx.tx.execute(sql`
    select id from app.orders_to_follow(${input.entityId}::smallint, ${input.afterId}::uuid,
                                        ${ORDERS_TO_FOLLOW_PAGE}) as id`)) as unknown as {
    id: string;
  }[];
  return rows.map((r) => r.id);
}
