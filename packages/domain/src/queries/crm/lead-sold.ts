import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';

/**
 * Whether a lead is sold, so it may be marked as won (`win_needs_order`): a quote of it is
 * accepted, or an order of it is confirmed and not cancelled. The one rule of the win's guard and of
 * the board that offers it, read with the lead under the caller's policies.
 */
export function leadSoldSql(leadId: SQLWrapper): SQL {
  return sql`(exists (select 1 from quotes q
                       where q.opportunity_id = ${leadId} and q.state = 'accepted')
           or exists (select 1 from sales_orders so
                       where so.opportunity_id = ${leadId}
                         and so.state in ('confirmed', 'partially_dispatched', 'dispatched',
                                          'invoiced', 'closed')))`;
}
