import {
  ListReceiptsToPutAwayInput,
  RECEIPTS_TO_PUT_AWAY_MAX,
  ReceiptsToPutAwayDto,
  type LineToPutAwayDto,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { assertEntityInScope } from '../../commands/imports/shared';
import { receiptLinesInReceiving } from '../../stock/put-away';
import { parseQueryInput } from '../parse-input';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const uuids = (ids: readonly string[]) => sql`${`{${ids.join(',')}}`}::uuid[]`;

interface ReceiptRow {
  id: string;
  grnNo: string;
  hubId: string;
  hubName: string;
  receivedAt: Date | string;
}

interface LineRow extends Omit<LineToPutAwayDto, 'qty'> {
  position: number;
}

/**
 * `inventory.receipt.to_put_away` (W8): the goods receipts of a company with something still in the
 * receiving bin it came into, the newest first, each with its lines, how much of each stands there,
 * the shelf that holds most of the item already and the shelves of its hub. For a holder of
 * `inventory.stock.read`; who may move it is the command's to ask. Row security hides from a
 * counter what a live count covers, and never a cost is read.
 */
export async function listReceiptsToPutAway(
  ctx: Ctx,
  rawInput: unknown,
): Promise<ReceiptsToPutAwayDto> {
  const input = parseQueryInput(
    ListReceiptsToPutAwayInput,
    rawInput,
    'inventory.receipt.to_put_away',
  );
  assertEntityInScope(ctx.entityIds, input.entityId);
  checkPermission(ctx.principal, 'inventory.stock.read', 'entity');
  const { entityId, purchaseOrderId } = input;
  const waiting = await receiptLinesInReceiving(
    ctx.tx,
    entityId,
    purchaseOrderId === undefined ? sql`true` : sql`r.po_id = ${purchaseOrderId}::uuid`,
  );
  if (waiting.length === 0) return { receipts: [], more: false };
  const rows = (await ctx.tx.execute(sql`
    select r.id, r.grn_no as "grnNo", r.warehouse_id as "hubId", w.name as "hubName",
           r.received_at as "receivedAt"
      from goods_receipts r join warehouses w on w.id = r.warehouse_id
     where r.id = any(${uuids([...new Set(waiting.map((line) => line.receiptId))])})
     order by r.received_at desc, r.id desc
     limit ${RECEIPTS_TO_PUT_AWAY_MAX + 1}`)) as unknown as ReceiptRow[];
  const receipts = rows.slice(0, RECEIPTS_TO_PUT_AWAY_MAX);
  const shown = new Set(receipts.map((receipt) => receipt.id));
  const qtyOf = new Map(
    waiting.flatMap((line) =>
      shown.has(line.receiptId) ? [[line.receiptLineId, line] as const] : [],
    ),
  );
  const lines = (await ctx.tx.execute(sql`
    select l.id as "receiptLineId", l.item_id as "itemId", i.name as "itemName", i.sku, i.unit,
           pl.line_no as position,
           (select b.bin_id from stock_balances b join bins bn on bn.id = b.bin_id
             where b.entity_id = l.entity_id and b.item_id = l.item_id
               and b.warehouse_id = r.warehouse_id and b.qty_on_hand > 0
               and bn.kind = 'storage' and bn.archived_at is null
             order by b.qty_on_hand desc, bn.code, bn.id
             limit 1) as "shelfId"
      from goods_receipt_lines l
      join goods_receipts r on r.id = l.receipt_id
      join po_lines pl on pl.id = l.po_line_id
      join items i on i.id = l.item_id
     where l.id = any(${uuids([...qtyOf.keys()])})
     order by pl.line_no, l.id`)) as unknown as LineRow[];
  const shelves = (await ctx.tx.execute(sql`
    select b.id, b.code, b.warehouse_id as "hubId" from bins b
     where b.warehouse_id = any(${uuids([...new Set(receipts.map((r) => r.hubId))])})
       and b.kind = 'storage' and b.archived_at is null
     order by b.code, b.id`)) as unknown as { id: string; code: string; hubId: string }[];
  return ReceiptsToPutAwayDto.parse({
    receipts: receipts.map(({ id, hubId, ...receipt }) => ({
      ...receipt,
      receiptId: id,
      entityId,
      receivedAt: new Date(receipt.receivedAt).toISOString(),
      lines: lines.flatMap(({ position: _position, ...line }) => {
        const here = qtyOf.get(line.receiptLineId);
        return here?.receiptId === id ? [{ ...line, qty: here.qty }] : [];
      }),
      shelves: shelves.flatMap((shelf) =>
        shelf.hubId === hubId ? [{ id: shelf.id, code: shelf.code }] : [],
      ),
    })),
    more: rows.length > receipts.length,
  });
}
