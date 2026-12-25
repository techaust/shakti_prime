import type { FunnelGroup } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { inPeriod } from './shared';

// What the reports read of the leads made in a period: which leads they are, what is known of
// each, and how a group of them is counted. The funnel, ad ROI and the page that shows both
// (`leads-and-orders.ts`) count with the same words, so their figures cannot part.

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
function periodLeadsSql(
  entityId: number,
  period: { start: string; end: string },
  segment: string | null,
) {
  return sql`
    select o.id, o.entity_id, o.source_id, o.owner_id, o.state, o.qualified_at,
           pl.segment, ${LEAD_CAMPAIGN_SQL} as campaign
      from opportunities o
      join pipelines pl on pl.id = o.pipeline_id
     where o.entity_id = ${entityId}
       and ${inPeriod(sql`o.created_at`, period)}
       and (o.archived_at is null or o.anonymised_at is not null)
       ${segment === null ? sql`` : sql`and pl.segment = ${segment}`}`;
}

/** The leads of the period, each with whether any quote was made for it, for `FUNNEL_FIGURES`. */
export function funnelLeadsSql(...of: Parameters<typeof periodLeadsSql>) {
  return sql`
    select x.*, ${QUOTED_SQL} as quoted
      from (${periodLeadsSql(...of)}) x`;
}

const QUOTED_SQL = sql`exists (select 1 from quotes q
                         where q.opportunity_id = x.id and q.entity_id = x.entity_id)`;

/** The orders confirmed from a lead, other than cancelled ones, with their value. */
const LEAD_ORDERS_SQL = sql`
      left join lateral (
        select count(*)::int as orders, sum(so.grand_total) as orders_value
          from sales_orders so
         where so.opportunity_id = x.id and so.entity_id = x.entity_id
           and so.confirmed_at is not null and so.state <> 'cancelled') so on true`;

/** The leads of the period, each with its confirmed orders and their value, for `ORDER_FIGURES`. */
export function leadsWithOrdersSql(...of: Parameters<typeof periodLeadsSql>) {
  return sql`
    select x.*, so.orders, so.orders_value
      from (${periodLeadsSql(...of)}) x ${LEAD_ORDERS_SQL}`;
}

/** The leads of the period with both, read once. */
export function leadsQuotedWithOrdersSql(...of: Parameters<typeof periodLeadsSql>) {
  return sql`
    select x.*, ${QUOTED_SQL} as quoted, so.orders, so.orders_value
      from (${periodLeadsSql(...of)}) x ${LEAD_ORDERS_SQL}`;
}

/** The funnel's counts over the leads named `l`. */
export const FUNNEL_FIGURES = sql`
    count(*)::int as leads,
    count(*) filter (where l.qualified_at is not null)::int as qualified,
    count(*) filter (where l.quoted)::int as quoted,
    count(*) filter (where l.state = 'won')::int as won,
    count(*) filter (where l.state = 'lost')::int as lost`;

export interface FunnelFiguresRow {
  leads: number;
  qualified: number;
  quoted: number;
  won: number;
  lost: number;
}

/** What the leads named `l` ordered. */
export const ORDER_FIGURES = sql`
    coalesce(sum(l.orders), 0)::int as orders,
    coalesce(sum(l.orders_value), 0)::numeric(14, 2)::text as orders_value`;

export interface OrderFiguresRow {
  orders: number;
  orders_value: string;
}

/** What each grouping of the leads named `l` is keyed and named by. */
export const LEAD_GROUPS: Readonly<Record<FunnelGroup, { key: SQL; name: SQL; join: SQL }>> = {
  source: {
    key: sql`l.source_id::text`,
    name: sql`s.name`,
    join: sql`left join lead_sources s on s.id = l.source_id`,
  },
  campaign: { key: sql`l.campaign`, name: sql`l.campaign`, join: sql`` },
  caller: {
    key: sql`l.owner_id::text`,
    name: sql`p.display_name`,
    join: sql`left join principals p on p.id = l.owner_id`,
  },
  segment: { key: sql`l.segment`, name: sql`null::text`, join: sql`` },
};
