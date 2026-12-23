import {
  LeadsAndOrdersDto,
  LeadsAndOrdersInput,
  REPORT_ROWS_MAX,
  type LeadsAndOrdersFiguresDto,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { parseQueryInput } from '../parse-input';
import {
  FUNNEL_FIGURES,
  LEAD_GROUPS,
  leadsQuotedWithOrdersSql,
  ORDER_FIGURES,
  type FunnelFiguresRow,
  type OrderFiguresRow,
} from './lead-figures';
import { chosenPeriod, comparedPeriod, requireReport, type ReportCtx } from './shared';

type FiguresRow = FunnelFiguresRow & OrderFiguresRow;

const NOTHING: FiguresRow = {
  leads: 0,
  qualified: 0,
  quoted: 0,
  won: 0,
  lost: 0,
  orders: 0,
  orders_value: '0.00',
};

const figuresOf = (r: FiguresRow): LeadsAndOrdersFiguresDto => ({
  leads: r.leads,
  qualified: r.qualified,
  quoted: r.quoted,
  won: r.won,
  lost: r.lost,
  orders: r.orders,
  ordersValue: r.orders_value,
});

/**
 * Where leads and orders come from (docs/runs/phase7/vs-insight.md point 3): the funnel's counts and
 * ad ROI's orders over the same leads, by source, campaign, caller or business line, each figure the
 * one its own report gives. The rows and the totals are one statement over the period's leads, read
 * once; `before` is the totals of the matching earlier days (`comparedPeriod()`), under the same
 * viewer in the same transaction. A caller and a business line have no order figures: a lead's
 * orders are told by where the lead came from. Needs both reports' grants (`reports.read` and
 * `crm.lead.read`); row security decides the leads and their orders, so a team lead's page, and its
 * comparison, are their team's.
 */
export async function readLeadsAndOrders(
  ctx: ReportCtx,
  raw: unknown,
  now: Date = new Date(),
): Promise<LeadsAndOrdersDto> {
  const input = parseQueryInput(LeadsAndOrdersInput, raw, 'reports.leads_and_orders');
  requireReport(ctx, input.entityId, 'funnel');
  requireReport(ctx, input.entityId, 'ad_roi');
  const { groupBy, segment = null, ...dates } = input.filters;
  const period = chosenPeriod(input.period, dates, now);
  const before = comparedPeriod(input.period, period);
  const group = LEAD_GROUPS[groupBy];
  const max = REPORT_ROWS_MAX.funnel;
  const [answered, earlier] = await Promise.all([
    ctx.tx.execute(sql`
      with l as materialized (${leadsQuotedWithOrdersSql(input.entityId, period, segment)}),
      g as (
        select false as is_total, ${group.key} as key, ${group.name} as name,
               ${FUNNEL_FIGURES}, ${ORDER_FIGURES}
          from l ${group.join}
         group by 2, 3
         order by count(*) desc, 2 nulls last
         limit ${max + 1}
      )
      select * from g
      union all
      select true, null, null, ${FUNNEL_FIGURES}, ${ORDER_FIGURES} from l
       order by is_total, leads desc, key nulls last`) as unknown as Promise<
      (FiguresRow & { is_total: boolean; key: string | null; name: string | null })[]
    >,
    ctx.tx.execute(sql`
      with l as materialized (${leadsQuotedWithOrdersSql(input.entityId, before, segment)})
      select ${FUNNEL_FIGURES}, ${ORDER_FIGURES} from l`) as unknown as Promise<FiguresRow[]>,
  ]);
  const groups = answered.filter((r) => !r.is_total);
  const withOrders = groupBy === 'source' || groupBy === 'campaign';
  return LeadsAndOrdersDto.parse({
    entityId: input.entityId,
    from: period.from,
    to: period.to,
    groupBy,
    segment,
    rows: groups.slice(0, max).map((r) => ({
      key: r.key,
      name: r.name,
      ...figuresOf(r),
      ...(withOrders ? {} : { orders: null, ordersValue: null }),
    })),
    truncated: groups.length > max,
    totals: figuresOf(answered.find((r) => r.is_total) ?? NOTHING),
    before: { from: before.from, to: before.to, totals: figuresOf(earlier[0] ?? NOTHING) },
  });
}
