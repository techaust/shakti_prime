import {
  DomainError,
  PurchaseArrivalsDto,
  ReadPurchaseArrivalsInput,
  type ArrivalLineDto,
  type VendorPersonDto,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { parseQueryInput } from '../parse-input';
import { assertOrdersReader, buyingCompanies } from './purchase-work';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

interface ReceiptRow extends Record<string, unknown> {
  id: string;
  grnNo: string;
  state: string;
  receivedAt: Date | string;
  receivedByName: string | null;
  vendorInvoiceNo: string | null;
  vendorInvoiceDate: string | null;
  reversedAt: Date | string | null;
  reversedByName: string | null;
  reverseReason: string | null;
  lines: ArrivalLineDto[];
}

/**
 * What came in on a purchase order (docs/runs/phase7/vs-buying.md, B3): each receipt, the newest
 * first and the reversed ones too, with who took them back and why, and with every line's bin and serial numbers; and the first of the
 * vendor's people, whom to call about the rest. No rate is read: what a unit cost stands in
 * `goods_receipt_line_rates`, which this never touches.
 */
export async function readPurchaseArrivals(
  ctx: Ctx,
  rawInput: unknown,
): Promise<PurchaseArrivalsDto> {
  assertOrdersReader(ctx.principal);
  const input = parseQueryInput(ReadPurchaseArrivalsInput, rawInput, 'procurement.work.arrivals');
  const [order] = (await ctx.tx.execute(sql`
    select p.id, c.person
      from purchase_orders p
      left join lateral (
        select json_build_object('name', vc.name, 'role', vc.role, 'phone', vc.phone_e164) as person
          from vendor_contacts vc
         where vc.vendor_id = p.vendor_id order by vc.position limit 1) c on true
     where p.id = ${input.purchaseOrderId}
       and p.entity_id = any(${buyingCompanies(ctx)})`)) as unknown as {
    id: string;
    person: VendorPersonDto | null;
  }[];
  if (order === undefined) {
    throw new DomainError('not_found', `purchase order ${input.purchaseOrderId} is not readable`, {
      reason: 'purchase_order_missing',
    });
  }
  const receipts = (await ctx.tx.execute(sql`
    select g.id, g.grn_no as "grnNo", g.state, g.received_at as "receivedAt",
           rb.display_name as "receivedByName", g.vendor_invoice_no as "vendorInvoiceNo",
           g.vendor_invoice_date::text as "vendorInvoiceDate", g.reversed_at as "reversedAt",
           vb.display_name as "reversedByName", g.reverse_reason as "reverseReason", x.lines
      from goods_receipts g
      left join principals rb on rb.id = g.received_by
      left join principals vb on vb.id = g.reversed_by
      cross join lateral (
        select coalesce(json_agg(json_build_object(
                 'id', gl.id, 'itemId', i.id, 'sku', i.sku, 'itemName', i.name,
                 'qty', gl.qty::text, 'purchaseUnit', l.purchase_unit, 'binCode', b.code,
                 'held', b.kind = 'quarantine',
                 'serials', coalesce(s.serials, '[]'::json)) order by l.line_no), '[]') as lines
          from goods_receipt_lines gl
          join po_lines l on l.id = gl.po_line_id
          join items i on i.id = l.item_id
          join bins b on b.id = gl.bin_id
          left join lateral (
            select json_agg(json_build_object('id', n.id, 'serialNo', n.serial_no)
                            order by n.serial_no) as serials
              from serials n where n.receipt_line_id = gl.id) s on true
         where gl.receipt_id = g.id) x
     where g.po_id = ${order.id}
     order by g.received_at desc, g.id desc`)) as unknown as ReceiptRow[];
  return PurchaseArrivalsDto.parse({
    purchaseOrderId: order.id,
    person: order.person,
    receipts: receipts.map(({ reversedAt, reversedByName, reverseReason, ...r }) => ({
      ...r,
      receivedAt: new Date(r.receivedAt).toISOString(),
      reversal:
        reversedAt === null
          ? null
          : {
              at: new Date(reversedAt).toISOString(),
              byName: reversedByName,
              reason: reverseReason,
            },
    })),
  });
}
