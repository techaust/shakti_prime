import {
  AGEING_ROWS_MAX,
  AgeingAmountsDto,
  AgeingDto,
  AgeingInput,
  DomainError,
  hasGrant,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { istCalendarDate } from '../../numbering/financial-year';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { parseQueryInput } from '../parse-input';

interface AmountsRow {
  first: string;
  second: string;
  third: string;
  beyond: string;
  total: string;
}

const amountsOf = (r: AmountsRow): AgeingAmountsDto =>
  AgeingAmountsDto.parse({
    first: r.first,
    second: r.second,
    third: r.third,
    beyond: r.beyond,
    total: r.total,
  });

/**
 * The ageing view (docs/03-roadmap-appendix/phase5.md §7.2, PRD FIN-04): one company's payments
 * still waiting for money (due or part paid, with something left to pay) today in India, per customer and dealer, bucketed by
 * days past their due date at `WORKSHOP_DEFAULTS.finance.ageingBucketDays` (0–30, 31–60, 61–90,
 * over 90). Read under the viewer's own `finance.read` (the milestones' row security, over each
 * order's lead or dealer relationship), so a team lead sees their team's and a caller their own;
 * a customer's name only where the viewer reads the customer. `at` is the clock. Largest outstanding first, at most
 * `AGEING_ROWS_MAX` rows; the totals cover every row. Every sum is the database's.
 */
export async function readAgeing(
  ctx: Pick<RequestContext, 'tx' | 'entityIds' | 'principal'>,
  raw: unknown,
  at: Date = new Date(),
): Promise<AgeingDto> {
  const input = parseQueryInput(AgeingInput, raw, 'finance.ageing');
  if (!hasGrant(ctx.principal.permissions, 'finance.read', 'own')) {
    throw new DomainError('forbidden', 'finance.read is required');
  }
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const asOf = istCalendarDate(at);
  const [b1, b2, b3] = WORKSHOP_DEFAULTS.finance.ageingBucketDays;
  const kind =
    input.kind === 'dealer'
      ? sql`and so.account_type = 'dealer'`
      : input.kind === 'customer'
        ? sql`and so.account_type <> 'dealer'`
        : sql``;
  const open = sql`
    select so.account_id, so.account_type = 'dealer' as dealer,
           m.amount - m.paid_amount as owed, ${asOf}::date - m.due_on as days
      from payment_milestones m
      join sales_orders so on so.id = m.sales_order_id and so.entity_id = m.entity_id
     where m.entity_id = ${input.entityId}
       and m.state in ('due', 'part_paid')
       and m.amount - m.paid_amount > 0
       and m.due_on is not null
       ${kind}`;
  const sums = sql`
    coalesce(sum(o.owed) filter (where o.days <= ${b1}), 0)::numeric(14, 2)::text as first,
    coalesce(sum(o.owed) filter (where o.days > ${b1} and o.days <= ${b2}), 0)::numeric(14, 2)::text as second,
    coalesce(sum(o.owed) filter (where o.days > ${b2} and o.days <= ${b3}), 0)::numeric(14, 2)::text as third,
    coalesce(sum(o.owed) filter (where o.days > ${b3}), 0)::numeric(14, 2)::text as beyond,
    coalesce(sum(o.owed), 0)::numeric(14, 2)::text as total`;
  const [rows, totals] = await Promise.all([
    ctx.tx.execute(sql`
      with open as (${open})
      select o.account_id, a.name, bool_or(o.dealer) as dealer, ${sums}
        from open o
        left join accounts a on a.id = o.account_id
       group by o.account_id, a.name
       order by sum(o.owed) desc, o.account_id
       limit ${AGEING_ROWS_MAX + 1}`) as unknown as Promise<
      (AmountsRow & { account_id: string; name: string | null; dealer: boolean })[]
    >,
    ctx.tx.execute(sql`with open as (${open}) select ${sums} from open o`) as unknown as Promise<
      AmountsRow[]
    >,
  ]);
  const total = totals[0];
  if (total === undefined) throw new DomainError('internal', 'the totals answered nothing');
  return AgeingDto.parse({
    entityId: input.entityId,
    kind: input.kind,
    asOf,
    bucketDays: [b1, b2, b3],
    rows: rows.slice(0, AGEING_ROWS_MAX).map((r) => ({
      accountId: r.account_id,
      name: r.name,
      dealer: r.dealer,
      amounts: amountsOf(r),
    })),
    totals: amountsOf(total),
    truncated: rows.length > AGEING_ROWS_MAX,
  });
}
