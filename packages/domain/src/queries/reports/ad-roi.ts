import { AdRoiDto, AdRoiInput, REPORT_ROWS_MAX } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { parseQueryInput } from '../parse-input';
import { periodLeadsSql } from './funnel';
import { capRows, reportPeriod, requireReport, type ReportCtx } from './shared';

interface FiguresRow {
  leads: number;
  won: number;
  orders: number;
  orders_value: string;
}

/**
 * Ad ROI (RP1a point 4.2, BLUEPRINT §8.10): per source and campaign, the leads made in the
 * period, those won, and the orders confirmed from them (not cancelled) with their value. The BOS
 * holds no ad spend, so this is attribution only; the spend is the owner's question, never a
 * figure made up here. Largest group first, at most `REPORT_ROWS_MAX.ad_roi`; the totals count
 * every lead. `reports.read` and `crm.lead.read`; row security decides the leads and orders.
 */
export async function readAdRoi(
  ctx: ReportCtx,
  raw: unknown,
  now: Date = new Date(),
): Promise<AdRoiDto> {
  const input = parseQueryInput(AdRoiInput, raw, 'reports.ad_roi');
  requireReport(ctx, input.entityId, 'crm.lead.read');
  const period = reportPeriod(input, now);
  const leads = sql`
    select x.source_id, x.campaign, x.state, so.orders, so.orders_value
      from (${periodLeadsSql(input.entityId, period, null)}) x
      left join lateral (
        select count(*)::int as orders, sum(so.grand_total) as orders_value
          from sales_orders so
         where so.opportunity_id = x.id and so.entity_id = x.entity_id
           and so.confirmed_at is not null and so.state <> 'cancelled') so on true`;
  const figures = sql`
    count(*)::int as leads,
    count(*) filter (where l.state = 'won')::int as won,
    coalesce(sum(l.orders), 0)::int as orders,
    coalesce(sum(l.orders_value), 0)::numeric(14, 2)::text as orders_value`;
  const [rows, totals] = await Promise.all([
    ctx.tx.execute(sql`
      with l as materialized (${leads})
      select l.source_id::text as source_id, s.name as source_name, l.campaign, ${figures}
        from l
        left join lead_sources s on s.id = l.source_id
       group by l.source_id, s.name, l.campaign
       order by count(*) desc, s.name nulls last, l.campaign nulls last
       limit ${REPORT_ROWS_MAX.ad_roi + 1}`) as unknown as Promise<
      (FiguresRow & {
        source_id: string | null;
        source_name: string | null;
        campaign: string | null;
      })[]
    >,
    ctx.tx.execute(
      sql`with l as materialized (${leads}) select ${figures} from l`,
    ) as unknown as Promise<FiguresRow[]>,
  ]);
  const capped = capRows(rows, REPORT_ROWS_MAX.ad_roi);
  const total = totals[0] ?? { leads: 0, won: 0, orders: 0, orders_value: '0.00' };
  return AdRoiDto.parse({
    report: 'ad_roi',
    entityId: input.entityId,
    from: period.from,
    to: period.to,
    rows: capped.rows.map((r) => ({
      sourceId: r.source_id,
      sourceName: r.source_name,
      campaign: r.campaign,
      leads: r.leads,
      won: r.won,
      orders: r.orders,
      ordersValue: r.orders_value,
    })),
    totals: {
      leads: total.leads,
      won: total.won,
      orders: total.orders,
      ordersValue: total.orders_value,
    },
    truncated: capped.truncated,
  });
}
