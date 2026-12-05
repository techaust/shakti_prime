import { sql, type SQL } from 'drizzle-orm';

/**
 * An order's segment, for the reports (RP1a's rule, FN6 point 7): the pipeline segment of the
 * order's lead; a dealer's order with no lead is `dealer_wholesale`; else its project's segment (its
 * live project first, else its latest); else null ("No segment"). Read under the viewer's own
 * policies on the lead and the project. `order` is the alias of `sales_orders` in the query; one
 * helper for every report that groups orders by segment.
 */
export function orderSegmentSql(order: string): SQL {
  const so = sql.raw(order);
  return sql`coalesce(
    (select pl.segment from opportunities o join pipelines pl on pl.id = o.pipeline_id
      where o.id = ${so}.opportunity_id),
    case when ${so}.opportunity_id is null and ${so}.account_type = 'dealer'
         then 'dealer_wholesale' end,
    (select pr.segment from projects pr
      where pr.sales_order_id = ${so}.id and pr.entity_id = ${so}.entity_id
      order by pr.state = 'cancelled', pr.created_at desc, pr.id desc limit 1))`;
}
