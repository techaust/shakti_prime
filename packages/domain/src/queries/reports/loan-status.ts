import {
  CUSTOMER_LOAN_STATES,
  LoanStatusDto,
  LoanStatusInput,
  REPORT_ROWS_MAX,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { parseQueryInput } from '../parse-input';
import { capRows, inPeriod, reportPeriod, requireReport, type ReportCtx } from './shared';

/**
 * Loan status (RP1a point 4.6, BLUEPRINT §8.10): the customer loans (J2) applied for in the
 * period, by the state each is in now, with the count and the oldest's whole days in that state
 * (to now), of the orders the viewer reads, as each order's Loan tab lists them. `reports.read`
 * with `crm.account.read`, the grant the loans are read with, and `crm.lead.read`, the grant a
 * customer's order is opened with (`REPORT_GRANT`); row security decides the loans and the orders.
 */
export async function readLoanStatus(
  ctx: ReportCtx,
  raw: unknown,
  now: Date = new Date(),
): Promise<LoanStatusDto> {
  const input = parseQueryInput(LoanStatusInput, raw, 'reports.loan_status');
  requireReport(ctx, input.entityId, 'loan_status');
  const period = reportPeriod(input, now);
  const rows = (await ctx.tx.execute(sql`
    select l.state, count(*)::int as loans,
           floor(extract(epoch from ${now.toISOString()}::timestamptz - min(l.state_changed_at)) / 86400)::int as oldest_days
      from customer_loans l
     where l.entity_id = ${input.entityId}
       and ${inPeriod(sql`l.created_at`, period)}
       -- Only the loans of orders the viewer opens, as each order's Loan tab lists them.
       and exists (select 1 from sales_orders so
                    where so.id = l.sales_order_id and so.entity_id = l.entity_id)
     group by l.state
     order by array_position(${`{${CUSTOMER_LOAN_STATES.join(',')}}`}::text[], l.state)
     limit ${REPORT_ROWS_MAX.loan_status + 1}`)) as unknown as {
    state: string;
    loans: number;
    oldest_days: number;
  }[];
  const capped = capRows(rows, REPORT_ROWS_MAX.loan_status);
  return LoanStatusDto.parse({
    report: 'loan_status',
    entityId: input.entityId,
    from: period.from,
    to: period.to,
    rows: capped.rows.map((r) => ({
      state: r.state,
      loans: r.loans,
      oldestDays: Math.max(r.oldest_days, 0),
    })),
    loans: rows.reduce((n, r) => n + r.loans, 0),
    truncated: capped.truncated,
  });
}
