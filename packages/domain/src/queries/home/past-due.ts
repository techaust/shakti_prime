import { HomePastDueDto } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import {
  byId,
  homeToday,
  oneCompany,
  readSet,
  waitingPage,
  waitingParts,
  type HomeCtx,
} from './waiting';

const BUCKETS = ['first', 'second', 'third', 'beyond'] as const;

/**
 * The customers with a payment past its due date and what each owes of it, by days past the date:
 * the ageing view's open payments (`readAgeing`) without those not yet due, which its first bucket
 * holds as well.
 */
export function pastDueSql(entityId: number, day: string): SQL {
  const [b1, b2, b3] = WORKSHOP_DEFAULTS.finance.ageingBucketDays;
  const owed = (days: SQL) => sql`coalesce(sum(d.owed) filter (where ${days}), 0)`;
  return sql`
    select d.account_id as id, (min(d.due_on) + 1)::timestamp at time zone 'Asia/Kolkata' as at,
           max(d.days) as days, sum(d.owed) as owed,
           ${owed(sql`d.days <= ${b1}`)} as first,
           ${owed(sql`d.days > ${b1} and d.days <= ${b2}`)} as second,
           ${owed(sql`d.days > ${b2} and d.days <= ${b3}`)} as third,
           ${owed(sql`d.days > ${b3}`)} as beyond
      from (select so.account_id, m.due_on, ${day}::date - m.due_on as days,
                   m.amount - m.paid_amount as owed
              from payment_milestones m
              join sales_orders so on so.id = m.sales_order_id and so.entity_id = m.entity_id
             where m.entity_id = ${entityId} and m.state in ('due', 'part_paid')
               and m.amount - m.paid_amount > 0 and m.due_on < ${day}::date) d
     group by d.account_id`;
}

/**
 * Money past its due date, apart from the money not yet due: the customers it stands with, the
 * longest late first, and its sum by age. Read under the viewer's own `finance.read`, so a team
 * lead's is their team's and a caller's their own; a customer's name only where they read it.
 */
export async function homePastDue(
  ctx: HomeCtx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<HomePastDueDto> {
  const page = waitingPage(rawInput, 'home.customers_past_due');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'finance.read', 'own');
  const { day } = homeToday(now);
  const money = (column: string) =>
    sql`coalesce(sum(${sql.raw(`s.${column}`)}), 0)::numeric(14, 2)::text`;
  const set = await readSet<
    { id: string; at: Date | string; owed: string; days: number },
    Record<'amount' | (typeof BUCKETS)[number], string>
  >(
    ctx,
    pastDueSql(entityId, day),
    page,
    sql`select jsonb_build_object('amount', ${money('owed')}, 'first', ${money('first')},
                 'second', ${money('second')}, 'third', ${money('third')}, 'beyond', ${money('beyond')})
          from s`,
  );
  const names = await byId<{ id: string; name: string }>(
    ctx,
    set.rows.map((r) => r.id),
    (list) => sql`select a.id, a.name from accounts a where a.id = any(${list})`,
  );
  const { amount, ...buckets } = set.also;
  return HomePastDueDto.parse({
    ...waitingParts('customers_past_due', entityId, set, (r) => ({
      name: names.get(r.id)?.name ?? null,
      amount: r.owed,
      days: r.days,
    })),
    asOf: day,
    amount,
    bucketDays: WORKSHOP_DEFAULTS.finance.ageingBucketDays,
    buckets,
  });
}
