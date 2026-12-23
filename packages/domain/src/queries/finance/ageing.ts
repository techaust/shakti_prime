import {
  AGEING_ROWS_MAX,
  AgeingAmountsDto,
  AgeingDto,
  AgeingInput,
  DomainError,
  hasGrant,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { istCalendarDate } from '../../numbering/financial-year';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { parseQueryInput } from '../parse-input';

const BUCKETS = ['first', 'second', 'third', 'beyond', 'total'] as const;
type Bucket = (typeof BUCKETS)[number];

/** A customer's sums, each beside the same sum over every customer (`all_*`). */
type AgeingRow = Record<Bucket | `all_${Bucket}`, string> & {
  account_id: string;
  name: string | null;
  dealer: boolean;
};

const NOTHING_OWED: AgeingAmountsDto = {
  first: '0.00',
  second: '0.00',
  third: '0.00',
  beyond: '0.00',
  total: '0.00',
};

/**
 * The ageing view (docs/03-roadmap-appendix/phase5.md §7.2, PRD FIN-04): one company's payments
 * still waiting for money (due or part paid, with something left to pay) today in India, per customer and dealer, bucketed by
 * days past their due date at `WORKSHOP_DEFAULTS.finance.ageingBucketDays` (0–30, 31–60, 61–90,
 * over 90). Read under the viewer's own `finance.read` (the milestones' row security, over each
 * order's lead or dealer relationship), so a team lead sees their team's and a caller their own;
 * a customer's name only where the viewer reads the customer. `at` is the clock. Largest outstanding first, at most
 * `AGEING_ROWS_MAX` rows; the totals cover every row. Every sum is the database's, taken in one
 * statement, so the totals and the rows are of one moment and the open payments are read once.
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
  const owed = (days: SQL) => sql`coalesce(sum(o.owed) filter (where ${days}), 0)::numeric(14, 2)`;
  const both = BUCKETS.map((k) => {
    const c = sql.raw(k);
    return sql`p.${c}::text as ${c}, (sum(p.${c}) over ())::numeric(14, 2)::text as all_${c}`;
  });
  const rows = (await ctx.tx.execute(sql`
    with open as (
      select so.account_id, so.account_type = 'dealer' as dealer,
             m.amount - m.paid_amount as owed, ${asOf}::date - m.due_on as days
        from payment_milestones m
        join sales_orders so on so.id = m.sales_order_id and so.entity_id = m.entity_id
       where m.entity_id = ${input.entityId}
         and m.state in ('due', 'part_paid')
         and m.amount - m.paid_amount > 0
         and m.due_on is not null
         ${kind}),
    per_account as (
      select o.account_id, bool_or(o.dealer) as dealer,
             ${owed(sql`o.days <= ${b1}`)} as first,
             ${owed(sql`o.days > ${b1} and o.days <= ${b2}`)} as second,
             ${owed(sql`o.days > ${b2} and o.days <= ${b3}`)} as third,
             ${owed(sql`o.days > ${b3}`)} as beyond,
             sum(o.owed)::numeric(14, 2) as total
        from open o
       group by o.account_id),
    page as (
      select p.account_id, p.dealer, p.total as owes, ${sql.join(both, sql`, `)}
        from per_account p
       order by p.total desc, p.account_id
       limit ${AGEING_ROWS_MAX + 1})
    select p.*, a.name
      from page p
      left join accounts a on a.id = p.account_id
     order by p.owes desc, p.account_id`)) as unknown as AgeingRow[];
  const [largest] = rows;
  return AgeingDto.parse({
    entityId: input.entityId,
    kind: input.kind,
    asOf,
    bucketDays: [b1, b2, b3],
    rows: rows.slice(0, AGEING_ROWS_MAX).map((r) => ({
      accountId: r.account_id,
      name: r.name,
      dealer: r.dealer,
      amounts: AgeingAmountsDto.parse(Object.fromEntries(BUCKETS.map((k) => [k, r[k]]))),
    })),
    totals:
      largest === undefined
        ? NOTHING_OWED
        : AgeingAmountsDto.parse(Object.fromEntries(BUCKETS.map((k) => [k, largest[`all_${k}`]]))),
    truncated: rows.length > AGEING_ROWS_MAX,
  });
}
