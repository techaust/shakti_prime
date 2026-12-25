import {
  ConfirmedOrdersDto,
  hasGrant,
  LeadsAndOrdersBeforeDto,
  LeadsAndOrdersDto,
  LeadsAndOrdersInput,
  REPORT_ROWS_MAX,
  type LeadsAndOrdersFiguresDto,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { isAgent } from '../../command/run-command';
import { moneyFromPaise, toPaise } from '../../money/paise';
import { salesBySegmentSql } from '../home/home';
import { parseQueryInput } from '../parse-input';
import {
  FUNNEL_FIGURES,
  LEAD_GROUPS,
  leadsQuotedWithOrdersSql,
  ORDER_FIGURES,
  type FunnelFiguresRow,
  type OrderFiguresRow,
} from './lead-figures';
import { chosenPeriod, comparedPeriod, dayAsked, requireReport, type ReportCtx } from './shared';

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

/** The page's input, checked, with the gate both reports share. */
function asked(ctx: ReportCtx, raw: unknown, now: Date) {
  const input = parseQueryInput(LeadsAndOrdersInput, raw, 'reports.leads_and_orders');
  requireReport(ctx, input.entityId, 'funnel');
  requireReport(ctx, input.entityId, 'ad_roi');
  const { groupBy, segment = null, ...dates } = input.filters;
  const period = chosenPeriod(input.period, dates, dayAsked(input.today, now));
  return { entityId: input.entityId, choice: input.period, groupBy, segment, period };
}

/**
 * The orders confirmed in the days themselves, by Home's own statement (`salesBySegmentSql()`), for
 * whoever Home answers: a person who reads the company's leads. Null for anyone else. Row security
 * decides the orders, as it does there. A read of its own, with the page's own input: over a year
 * it takes 40 ms, which the report beside it need not wait for.
 */
export async function readOrdersConfirmed(
  ctx: ReportCtx,
  raw: unknown,
  now: Date = new Date(),
): Promise<ConfirmedOrdersDto | null> {
  const { entityId, segment, period } = asked(ctx, raw, now);
  if (isAgent(ctx.principal)) return null;
  if (!hasGrant(ctx.principal.permissions, 'crm.lead.read', 'entity')) return null;
  const lines = (await ctx.tx.execute(
    salesBySegmentSql([entityId], new Date(period.start), new Date(period.end)),
  )) as unknown as { segment: string | null; orders: number; orders_value: string }[];
  const counted = lines.filter((line) => segment === null || line.segment === segment);
  return ConfirmedOrdersDto.parse({
    orders: counted.reduce((n, line) => n + line.orders, 0),
    ordersValue: moneyFromPaise(counted.reduce((n, line) => n + toPaise(line.orders_value), 0n)),
  });
}

/**
 * Where leads and orders come from (docs/runs/phase7/vs-insight.md point 3): the funnel's counts and
 * ad ROI's orders over the same leads, by source, campaign, caller or business line, each figure the
 * one its own report gives. The rows and the totals are one statement over the period's leads, read
 * once. A caller and a business line have no order figures: a lead's orders are told by where the
 * lead came from. Needs both reports' grants (`reports.read` and `crm.lead.read`); row security
 * decides the leads and their orders, so a team lead's page is their team's. Beside the orders of
 * these leads the page sets the orders confirmed in the days (`readOrdersConfirmed()`).
 */
export async function readLeadsAndOrders(
  ctx: ReportCtx,
  raw: unknown,
  now: Date = new Date(),
): Promise<LeadsAndOrdersDto> {
  const { entityId, groupBy, segment, period } = asked(ctx, raw, now);
  const group = LEAD_GROUPS[groupBy];
  const max = REPORT_ROWS_MAX.funnel;
  const answered = (await ctx.tx.execute(sql`
    with l as materialized (${leadsQuotedWithOrdersSql(entityId, period, segment)}),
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
     order by is_total, leads desc, key nulls last`)) as unknown as (FiguresRow & {
    is_total: boolean;
    key: string | null;
    name: string | null;
  })[];
  const groups = answered.filter((r) => !r.is_total);
  const withOrders = groupBy === 'source' || groupBy === 'campaign';
  return LeadsAndOrdersDto.parse({
    entityId,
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
  });
}

/**
 * The same totals for the matching earlier days (`comparedPeriod()`), under the same viewer and for
 * the same business line. Read by itself, since a year of leads beside a year of leads takes twice
 * as long as one: the page shows its own days first.
 */
export async function readLeadsAndOrdersBefore(
  ctx: ReportCtx,
  raw: unknown,
  now: Date = new Date(),
): Promise<LeadsAndOrdersBeforeDto> {
  const { entityId, choice, segment, period } = asked(ctx, raw, now);
  const before = comparedPeriod(choice, period);
  const [totals = NOTHING] = (await ctx.tx.execute(sql`
    with l as materialized (${leadsQuotedWithOrdersSql(entityId, before, segment)})
    select ${FUNNEL_FIGURES}, ${ORDER_FIGURES} from l`)) as unknown as FiguresRow[];
  return LeadsAndOrdersBeforeDto.parse({
    from: before.from,
    to: before.to,
    totals: figuresOf(totals),
  });
}
