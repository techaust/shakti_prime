import { FunnelDto, FunnelInput, REPORT_ROWS_MAX } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { parseQueryInput } from '../parse-input';
import { FUNNEL_FIGURES, funnelLeadsSql, LEAD_GROUPS, type FunnelFiguresRow } from './lead-figures';
import { capRows, reportPeriod, requireReport, type ReportCtx } from './shared';

/**
 * Funnel by source, campaign, caller and business line (RP1a point 4.1, BLUEPRINT §8.10): the leads
 * made in the period, then how many reached Qualified (`qualified_at`), were quoted (any quote made
 * for them), were won and were lost, by source, by campaign, by caller (the lead's owner) or by
 * business line (the segment of the lead's pipeline). Largest group first, at most `REPORT_ROWS_MAX.funnel` groups; the totals count every lead. `reports.read` and
 * `crm.lead.read`; row security decides the leads.
 */
export async function readFunnel(
  ctx: ReportCtx,
  raw: unknown,
  now: Date = new Date(),
): Promise<FunnelDto> {
  const input = parseQueryInput(FunnelInput, raw, 'reports.funnel');
  requireReport(ctx, input.entityId, 'funnel');
  const period = reportPeriod(input, now);
  const segment = input.segment ?? null;
  const group = LEAD_GROUPS[input.groupBy];
  const leads = funnelLeadsSql(input.entityId, period, segment);
  const [rows, totals] = await Promise.all([
    ctx.tx.execute(sql`
      with l as materialized (${leads})
      select ${group.key} as key, ${group.name} as name, ${FUNNEL_FIGURES}
        from l ${group.join}
       group by 1, 2
       order by count(*) desc, 1 nulls last
       limit ${REPORT_ROWS_MAX.funnel + 1}`) as unknown as Promise<
      (FunnelFiguresRow & { key: string | null; name: string | null })[]
    >,
    ctx.tx.execute(
      sql`with l as materialized (${leads}) select ${FUNNEL_FIGURES} from l`,
    ) as unknown as Promise<FunnelFiguresRow[]>,
  ]);
  const capped = capRows(rows, REPORT_ROWS_MAX.funnel);
  const total = totals[0] ?? { leads: 0, qualified: 0, quoted: 0, won: 0, lost: 0 };
  return FunnelDto.parse({
    report: 'funnel',
    entityId: input.entityId,
    from: period.from,
    to: period.to,
    groupBy: input.groupBy,
    segment,
    rows: capped.rows.map((r) => ({
      key: r.key,
      name: r.name,
      leads: r.leads,
      qualified: r.qualified,
      quoted: r.quoted,
      won: r.won,
      lost: r.lost,
    })),
    totals: {
      leads: total.leads,
      qualified: total.qualified,
      quoted: total.quoted,
      won: total.won,
      lost: total.lost,
    },
    truncated: capped.truncated,
  });
}
