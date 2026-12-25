import type { RequestTx } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';

/** What a put-away movement names (`stock_movements.ref_type`): the receipt's line. */
export const RECEIPT_LINE_REF = 'goods_receipt_line';

export interface ReceiptLineInReceiving {
  receiptId: string;
  receiptLineId: string;
  itemId: string;
  binId: string;
  tracked: boolean;
  /** What of the line still stands in the receiving bin, to the ledger's three decimals. */
  qty: string;
}

/**
 * What of a company's goods receipts still stands in the receiving bins they came into (W8), over
 * the receipts `r` and their lines `l` that `only` leaves; for the list and for the command that
 * puts them away, so neither works it out another way. The rows are the caller's to read.
 *
 * Units with a serial number say it themselves. Of the rest the ledger keeps no pieces apart, so
 * what a bin holds of an item is counted against what came into it, the newest first: a receipt's
 * line for what it brought less what was put away for it by name, and whatever else came in, as a
 * transfer from another hub. What was moved out by hand is thereby taken for the oldest goods, and
 * all lines together never come to more than the bin holds.
 */
export async function receiptLinesInReceiving(
  tx: RequestTx,
  entityId: number,
  only: SQL,
): Promise<ReceiptLineInReceiving[]> {
  const undone = (movement: SQL) =>
    sql`exists (select 1 from stock_movements u where u.reverses_id = ${movement})`;
  const rows = (await tx.execute(sql`
    with held as materialized (
      select b.item_id, b.bin_id, b.qty_on_hand - b.qty_reserved as qty
        from stock_balances b
       where b.entity_id = ${entityId} and b.qty_on_hand > b.qty_reserved
         and b.bin_id = any(array(select bn.id from bins bn where bn.kind = 'receiving'))),
    asked as materialized (
      select l.id, l.receipt_id, l.item_id, l.bin_id, l.is_serial_tracked as tracked
        from held h
        join goods_receipt_lines l
          on l.item_id = h.item_id and l.bin_id = h.bin_id and l.entity_id = ${entityId}
        join goods_receipts r on r.id = l.receipt_id
       where r.state = 'posted' and ${only}),
    wanted as (
      select h.* from held h
       where exists (select 1 from asked a
                      where a.item_id = h.item_id and a.bin_id = h.bin_id and not a.tracked)),
    lots as (
      select l.id as line_id, l.item_id, l.bin_id, l.created_at as at, l.id as lot,
             l.stock_qty - coalesce((
               select sum(m.qty) from stock_movements m
                where m.ref_type = ${RECEIPT_LINE_REF} and m.ref_id = l.id
                  and m.from_bin_id = l.bin_id and not ${undone(sql`m.id`)}), 0) as qty
        from wanted w
        join goods_receipt_lines l
          on l.item_id = w.item_id and l.bin_id = w.bin_id and l.entity_id = ${entityId}
        join goods_receipts r on r.id = l.receipt_id and r.state = 'posted'
      union all
      select null, m.item_id, m.to_bin_id, m.moved_at, m.id, m.qty
        from wanted w
        join stock_movements m
          on m.item_id = w.item_id and m.to_bin_id = w.bin_id and m.entity_id = ${entityId}
       where m.reason not in ('receipt', 'reversal') and not ${undone(sql`m.id`)}),
    counted as (
      select x.line_id, x.qty, x.item_id, x.bin_id,
             coalesce(sum(x.qty) over (partition by x.item_id, x.bin_id order by x.at desc, x.lot desc
                        rows between unbounded preceding and 1 preceding), 0) as newer
        from lots x)
    select a.receipt_id as "receiptId", a.id as "receiptLineId", a.item_id as "itemId",
           a.bin_id as "binId", a.tracked, d.qty::numeric(12, 3)::text as qty
      from asked a
      -- Joined once: worked out line by line, the running total is added up anew for each of them.
      left join (select c.line_id, least(c.qty, w.qty - c.newer) as qty
                   from counted c
                   join wanted w on w.item_id = c.item_id and w.bin_id = c.bin_id) n
        on n.line_id = a.id and not a.tracked
      cross join lateral (
        select case when a.tracked
                    then (select count(*)::numeric from serials s
                           where s.receipt_line_id = a.id and s.bin_id = a.bin_id
                             and s.state = 'in_stock')
                    else n.qty end as qty) d
     where d.qty > 0
     order by a.receipt_id, a.id`)) as unknown as ReceiptLineInReceiving[];
  return rows;
}
