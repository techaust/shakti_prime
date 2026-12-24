import { QuoteToOrderDto, QuoteToOrderInput, REPORT_ROWS_MAX } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { parseQueryInput } from '../parse-input';
import { capRows, inPeriod, reportPeriod, requireReport, type ReportCtx } from './shared';

interface FiguresRow {
  quotes: number;
  accepted: number;
  orders: number;
  rate: string | null;
}

/**
 * Quote to order (RP1a point 4.3, BLUEPRINT §8.10): the quotes sent to the customer in the period,
 * those accepted, and the orders confirmed from them (not cancelled), with orders per quote as a
 * percentage, by segment (the lead's pipeline) or by caller (the lead's owner).
 *
 * The period is the time the quote was sent (`sent_at`, set once), whenever it was made; one
 * replaced by a re-quote is counted as the quote that replaced it, once that is sent. A quote whose
 * order was cancelled still counts as accepted (`accepted_via`). A quote sent before the time of
 * sending was kept has none, and no other date stands in for it: it is in no figure, and
 * `withoutSentTime` says how many of those made in the period there are. Those are the quotes that
 * still show they were sent (sent, or accepted at some time); one that lapsed or was withdrawn
 * without a sent time is not counted, since it may never have been sent. `reports.read` and
 * `crm.lead.read`; row security decides the quotes (each is read with its lead).
 */
export async function readQuoteToOrder(
  ctx: ReportCtx,
  raw: unknown,
  now: Date = new Date(),
): Promise<QuoteToOrderDto> {
  const input = parseQueryInput(QuoteToOrderInput, raw, 'reports.quote_to_order');
  requireReport(ctx, input.entityId, 'quote_to_order');
  const period = reportPeriod(input, now);
  const segment = input.segment ?? null;
  const ofLeads = sql`
      from quotes q
      join opportunities o on o.id = q.opportunity_id and o.entity_id = q.entity_id
      join pipelines pl on pl.id = o.pipeline_id
     where q.entity_id = ${input.entityId}
       ${segment === null ? sql`` : sql`and pl.segment = ${segment}`}`;
  const quotes = sql`
    select q.id, o.owner_id, pl.segment,
           (q.state = 'accepted' or q.accepted_via is not null) as accepted,
           exists (select 1 from sales_orders so
                    where so.quote_id = q.id and so.entity_id = q.entity_id
                      and so.confirmed_at is not null and so.state <> 'cancelled') as ordered
      ${ofLeads}
       and ${inPeriod(sql`q.sent_at`, period)}
       and q.state <> 'superseded'`;
  const figures = sql`
    count(*)::int as quotes,
    count(*) filter (where q.accepted)::int as accepted,
    count(*) filter (where q.ordered)::int as orders,
    round(100.0 * count(*) filter (where q.ordered) / nullif(count(*), 0), 1)::text as rate`;
  const group =
    input.groupBy === 'segment'
      ? { key: sql`q.segment`, name: sql`null::text`, join: sql`` }
      : {
          key: sql`q.owner_id::text`,
          name: sql`p.display_name`,
          join: sql`left join principals p on p.id = q.owner_id`,
        };
  const [rows, totals, noSentTime] = await Promise.all([
    ctx.tx.execute(sql`
      with q as materialized (${quotes})
      select ${group.key} as key, ${group.name} as name, ${figures}
        from q ${group.join}
       group by 1, 2
       order by count(*) desc, 1 nulls last
       limit ${REPORT_ROWS_MAX.quote_to_order + 1}`) as unknown as Promise<
      (FiguresRow & { key: string | null; name: string | null })[]
    >,
    ctx.tx.execute(
      sql`with q as materialized (${quotes}) select ${figures} from q`,
    ) as unknown as Promise<FiguresRow[]>,
    ctx.tx.execute(sql`
      select count(*)::int as quotes
        ${ofLeads}
       and ${inPeriod(sql`q.created_at`, period)}
       and q.sent_at is null
       and (q.state in ('sent', 'accepted') or q.accepted_via is not null)`) as unknown as Promise<
      { quotes: number }[]
    >,
  ]);
  const figuresOf = (r: FiguresRow) => ({
    quotes: r.quotes,
    accepted: r.accepted,
    orders: r.orders,
    ratePercent: r.rate === null ? null : Number(r.rate),
  });
  const capped = capRows(rows, REPORT_ROWS_MAX.quote_to_order);
  return QuoteToOrderDto.parse({
    report: 'quote_to_order',
    entityId: input.entityId,
    from: period.from,
    to: period.to,
    groupBy: input.groupBy,
    segment,
    rows: capped.rows.map((r) => ({ key: r.key, name: r.name, ...figuresOf(r) })),
    totals: figuresOf(totals[0] ?? { quotes: 0, accepted: 0, orders: 0, rate: null }),
    withoutSentTime: noSentTime[0]?.quotes ?? 0,
    truncated: capped.truncated,
  });
}
