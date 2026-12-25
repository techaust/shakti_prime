import {
  FulfilmentDto,
  FulfilmentInput,
  REPORT_ROWS_MAX,
  SegmentSchema,
  type FulfilmentFiguresDto,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { parseQueryInput } from '../parse-input';
import {
  capRows,
  inPeriod,
  numberOrNull,
  reportPeriod,
  requireReport,
  type ReportCtx,
  type ReportPeriod,
} from './shared';

interface FiguresRow {
  orders: number;
  delivered: number;
  open: number;
  median_days: string | null;
  p90_days: string | null;
  oldest_open_days: number | null;
}

/** The orders confirmed in the period, each with its business line and its last delivery. */
const confirmedOrdersSql = (entityId: number, period: ReportPeriod) => sql`
  select case when so.opportunity_id is null then 'dealer_wholesale' else pl.segment end as segment,
         so.state in ('dispatched', 'invoiced', 'closed') as delivered,
         so.state in ('confirmed', 'partially_dispatched') as open,
         so.confirmed_at,
         (select max(d.delivered_at) from dispatches d
           where d.sales_order_id = so.id and d.entity_id = so.entity_id
             and d.state = 'delivered') as last_delivered_at
    from sales_orders so
    left join opportunities o on o.id = so.opportunity_id and o.entity_id = so.entity_id
    left join pipelines pl on pl.id = o.pipeline_id
   where so.entity_id = ${entityId}
     and so.state <> 'cancelled' and so.confirmed_at is not null
     and ${inPeriod(sql`so.confirmed_at`, period)}`;

const DAYS = sql`greatest(extract(epoch from f.last_delivered_at - f.confirmed_at), 0) / 86400`;

/** `now` ages the orders still open. */
const figuresSql = (now: Date) => sql`
  count(*)::int as orders,
  count(*) filter (where f.delivered)::int as delivered,
  count(*) filter (where f.open)::int as open,
  round((percentile_cont(0.5) within group (order by ${DAYS})
         filter (where f.delivered and f.last_delivered_at is not null))::numeric, 1)::text as median_days,
  round((percentile_cont(0.9) within group (order by ${DAYS})
         filter (where f.delivered and f.last_delivered_at is not null))::numeric, 1)::text as p90_days,
  floor(extract(epoch from ${now.toISOString()}::timestamptz
                           - min(f.confirmed_at) filter (where f.open)) / 86400)::int as oldest_open_days`;

const figuresOf = (r: FiguresRow): FulfilmentFiguresDto => ({
  orders: r.orders,
  delivered: r.delivered,
  open: r.open,
  medianDays: numberOrNull(r.median_days),
  p90Days: numberOrNull(r.p90_days),
  oldestOpenDays: r.oldest_open_days === null ? null : Math.max(r.oldest_open_days, 0),
});

/** The totals line for a period: the report's own, and the comparison's. */
export async function fulfilmentTotals(
  ctx: ReportCtx,
  input: { entityId: number },
  period: ReportPeriod,
  now: Date,
): Promise<FulfilmentFiguresDto> {
  const [row] = (await ctx.tx.execute(sql`
    with f as materialized (${confirmedOrdersSql(input.entityId, period)})
    select ${figuresSql(now)} from f`)) as unknown as FiguresRow[];
  return figuresOf(
    row ?? {
      orders: 0,
      delivered: 0,
      open: 0,
      median_days: null,
      p90_days: null,
      oldest_open_days: null,
    },
  );
}

/**
 * Order fulfilment time (RP1a point 4.4, D2's part of point 10, BLUEPRINT §8.10): the orders
 * confirmed in the period (not cancelled), by business line (the segment of the order's lead's
 * pipeline; `dealer_wholesale` for a dealer's order with no lead). An order delivered in full
 * (dispatched, invoiced or closed) is timed from its confirmation to its last delivered dispatch
 * (D2's `dispatches.delivered_at`), with the median and the 90th percentile in days; an order
 * still confirmed or partly delivered is open, with the oldest's whole days since it was
 * confirmed (to now). `reports.read` with `crm.account.read` and `crm.lead.read`, the grants the
 * orders are opened with, and `inventory.stock.read`, D2's dispatch read (`REPORT_GRANT`); row
 * security decides the orders and their dispatches (`dispatches_read`). Selling facts only: no
 * value or cost.
 */
export async function readFulfilment(
  ctx: ReportCtx,
  raw: unknown,
  now: Date = new Date(),
): Promise<FulfilmentDto> {
  const input = parseQueryInput(FulfilmentInput, raw, 'reports.fulfilment');
  requireReport(ctx, input.entityId, 'fulfilment');
  const period = reportPeriod(input, now);
  const [rows, totals] = await Promise.all([
    ctx.tx.execute(sql`
      with f as materialized (${confirmedOrdersSql(input.entityId, period)})
      select f.segment, ${figuresSql(now)}
        from f
       group by f.segment
       order by array_position(${`{${SegmentSchema.options.join(',')}}`}::text[], f.segment)
       limit ${REPORT_ROWS_MAX.fulfilment + 1}`) as unknown as Promise<
      (FiguresRow & { segment: string })[]
    >,
    fulfilmentTotals(ctx, input, period, now),
  ]);
  const capped = capRows(rows, REPORT_ROWS_MAX.fulfilment);
  return FulfilmentDto.parse({
    report: 'fulfilment',
    entityId: input.entityId,
    from: period.from,
    to: period.to,
    rows: capped.rows.map((r) => ({ segment: r.segment, ...figuresOf(r) })),
    totals,
    truncated: capped.truncated,
  });
}
