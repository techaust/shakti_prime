import { FunnelDto, FunnelInput, REPORT_ROWS_MAX } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { parseQueryInput } from '../parse-input';
import { capRows, inPeriod, reportPeriod, requireReport, type ReportCtx } from './shared';

interface FiguresRow {
  leads: number;
  qualified: number;
  quoted: number;
  won: number;
  lost: number;
}

/**
 * The campaign a lead came from, as its attribution carries it: the website's `utm.campaign`,
 * else the ad platform's `campaignId`; none for a lead whose personal details were removed
 * (BLUEPRINT §7.9), which counts under "No campaign".
 */
export const LEAD_CAMPAIGN_SQL = sql`
  case when o.anonymised_at is null
       then coalesce(nullif(o.campaign_json #>> '{utm,campaign}', ''),
                     nullif(o.campaign_json ->> 'campaignId', ''))
  end`;

/**
 * The leads of a report's period (RP1a point 4.1): made in the period in one company, of one
 * segment when asked, read under the viewer's `crm.lead.read` (row security). A lead archived by a
 * merge into another is left out, as the leads list leaves it out; one archived because its
 * personal details were removed still counts.
 */
export function periodLeadsSql(
  entityId: number,
  period: { start: string; end: string },
  segment: string | null,
) {
  return sql`
    select o.id, o.entity_id, o.source_id, o.owner_id, o.state, o.qualified_at,
           ${LEAD_CAMPAIGN_SQL} as campaign
      from opportunities o
      join pipelines pl on pl.id = o.pipeline_id
     where o.entity_id = ${entityId}
       and ${inPeriod(sql`o.created_at`, period)}
       and (o.archived_at is null or o.anonymised_at is not null)
       ${segment === null ? sql`` : sql`and pl.segment = ${segment}`}`;
}

/**
 * Funnel by source, campaign and caller (RP1a point 4.1, BLUEPRINT §8.10): the leads made in the
 * period, then how many reached Qualified (`qualified_at`), were quoted (any quote made for them),
 * were won and were lost, by source, by campaign or by caller (the lead's owner). Largest group
 * first, at most `REPORT_ROWS_MAX.funnel` groups; the totals count every lead. `reports.read` and
 * `crm.lead.read`; row security decides the leads.
 */
export async function readFunnel(
  ctx: ReportCtx,
  raw: unknown,
  now: Date = new Date(),
): Promise<FunnelDto> {
  const input = parseQueryInput(FunnelInput, raw, 'reports.funnel');
  requireReport(ctx, input.entityId, 'crm.lead.read');
  const period = reportPeriod(input, now);
  const segment = input.segment ?? null;
  const group =
    input.groupBy === 'source'
      ? {
          key: sql`l.source_id::text`,
          name: sql`s.name`,
          join: sql`left join lead_sources s on s.id = l.source_id`,
        }
      : input.groupBy === 'caller'
        ? {
            key: sql`l.owner_id::text`,
            name: sql`p.display_name`,
            join: sql`left join principals p on p.id = l.owner_id`,
          }
        : { key: sql`l.campaign`, name: sql`l.campaign`, join: sql`` };
  const figures = sql`
    count(*)::int as leads,
    count(*) filter (where l.qualified_at is not null)::int as qualified,
    count(*) filter (where l.quoted)::int as quoted,
    count(*) filter (where l.state = 'won')::int as won,
    count(*) filter (where l.state = 'lost')::int as lost`;
  const leads = sql`
    select x.*, exists (select 1 from quotes q
                         where q.opportunity_id = x.id and q.entity_id = x.entity_id) as quoted
      from (${periodLeadsSql(input.entityId, period, segment)}) x`;
  const [rows, totals] = await Promise.all([
    ctx.tx.execute(sql`
      with l as materialized (${leads})
      select ${group.key} as key, ${group.name} as name, ${figures}
        from l ${group.join}
       group by 1, 2
       order by count(*) desc, 1 nulls last
       limit ${REPORT_ROWS_MAX.funnel + 1}`) as unknown as Promise<
      (FiguresRow & { key: string | null; name: string | null })[]
    >,
    ctx.tx.execute(
      sql`with l as materialized (${leads}) select ${figures} from l`,
    ) as unknown as Promise<FiguresRow[]>,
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
