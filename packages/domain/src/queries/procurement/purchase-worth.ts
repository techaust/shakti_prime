import {
  PurchaseOrdersWorthDto,
  ReadPurchaseOrderWorthInput,
  type PurchaseOrderState,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { toPaise } from '../../money/paise';
import { approvalHolds } from '../../procurement/approval-holds';
import { purchaseOrderTotals, type TotalsLine } from '../../procurement/po-totals';
import { parseQueryInput } from '../parse-input';
import { assertOrdersReader, buyingCompanies, uuids } from './purchase-work';
import { assertRateReader } from './vendor-read';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

interface WorthRow extends Record<string, unknown> {
  id: string;
  state: PurchaseOrderState;
  draftedBy: string;
  vendorActive: boolean;
  vendorStateCode: string | null;
  placeOfSupplyStateCode: string;
  updatedAt: Date | string;
  lines: TotalsLine[];
}

/**
 * What a page of purchase orders comes to with GST (docs/runs/phase7/vs-buying.md, B2), for a holder
 * of `procurement.rate.read` alone: checked here before anything is read, and by row security on
 * every rate. Each order's total is the tax engine's, from its lines as the sheet reads them, with
 * the time the order was last written: together what `procurement.po.approve` takes as the total and the
 * day its approver saw, both from one statement. An order the caller does not read is left out.
 */
export async function readPurchaseOrderWorth(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<PurchaseOrdersWorthDto> {
  assertOrdersReader(ctx.principal);
  assertRateReader(ctx.principal);
  const input = parseQueryInput(ReadPurchaseOrderWorthInput, rawInput, 'procurement.work.worth');
  const ids = [...new Set(input.purchaseOrderIds)];
  const rows = (await ctx.tx.execute(sql`
    select p.id, p.state, p.drafted_by as "draftedBy", v.is_active as "vendorActive",
           p.vendor_state_code as "vendorStateCode",
           p.place_of_supply_state_code as "placeOfSupplyStateCode", p.updated_at as "updatedAt",
           coalesce(json_agg(json_build_object('amount', r.amount::text,
                                               'taxRatePct', l.tax_rate_pct::text,
                                               'taxRateId', l.tax_rate_id)
                             order by l.line_no) filter (where l.id is not null), '[]') as lines
      from purchase_orders p
      join vendors v on v.id = p.vendor_id
      left join po_lines l on l.po_id = p.id
      left join po_line_rates r on r.po_line_id = l.id
     where p.id = any(${uuids(ids)}) and p.entity_id = any(${buyingCompanies(ctx)})
     group by p.id, v.is_active`)) as unknown as WorthRow[];
  const byId = new Map(rows.map((row) => [row.id, row]));
  return PurchaseOrdersWorthDto.parse({
    items: ids.flatMap((id) => {
      const row = byId.get(id);
      if (row === undefined) return [];
      const totals = purchaseOrderTotals(row.lines, row);
      return [
        {
          id,
          updatedAt: new Date(row.updatedAt).toISOString(),
          totals,
          approvalHolds: approvalHolds(
            {
              state: row.state,
              lineCount: row.lines.length,
              linesComplete: totals !== null,
              grandTotalPaise: totals === null ? null : toPaise(totals.grandTotal),
              vendorActive: row.vendorActive,
              draftedBy: row.draftedBy,
            },
            ctx.principal,
            now,
          ),
        },
      ];
    }),
  });
}
