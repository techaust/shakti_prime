import { AdRoiDto, AdRoiInput, REPORT_ROWS_MAX } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { parseQueryInput } from '../parse-input';
import { leadsWithOrdersSql, ORDER_FIGURES, type OrderFiguresRow } from './lead-figures';
import { capRows, reportPeriod, requireReport, type ReportCtx } from './shared';

interface FiguresRow extends OrderFiguresRow {
  leads: number;
  won: number;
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
  requireReport(ctx, input.entityId, 'ad_roi');
  const period = reportPeriod(input, now);
  const leads = leadsWithOrdersSql(input.entityId, period, null);
  const figures = sql`
    count(*)::int as leads,
    count(*) filter (where l.state = 'won')::int as won, ${ORDER_FIGURES}`;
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
