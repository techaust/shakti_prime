import type { ShownMatch } from '@shakti/contracts';
import { asMigrator } from '@shakti/db/testing';

/**
 * What the page says now of a waiting record and of an order it could be matched to, which a match
 * sends back (`LinkVoucherInput.shown`): the record's version and sum, and what the order still
 * owes, its open payments or its whole total while none is planned.
 */
export async function shownMatch(voucherId: string, orderId: string): Promise<ShownMatch> {
  const [row] = await asMigrator(
    (m) => m<{ version: number; amount: string; owed: string }[]>`
      select v.alter_id::int as version, v.amount::numeric(14, 2)::text as amount,
             (case when exists (select 1 from payment_milestones p where p.sales_order_id = so.id)
                   then (select coalesce(sum(p.amount - p.paid_amount), 0) from payment_milestones p
                          where p.sales_order_id = so.id
                            and p.state in ('pending', 'due', 'part_paid'))
                   else so.grand_total end)::numeric(14, 2)::text as owed
        from tally_vouchers v, sales_orders so
       where v.id = ${voucherId} and so.id = ${orderId}`,
  );
  if (row === undefined) throw new Error('no such record or order to match');
  return { version: row.version, amount: row.amount, owed: row.owed };
}
