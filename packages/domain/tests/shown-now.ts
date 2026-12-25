import { asMigrator } from '@shakti/db/testing';
import type { AnyCommand } from '../src/command/define-command';
import { asShownNow as visitsShownNow } from './schedule-shown';

// A press on a page opened just now, for the tests of a command's other rules:
// `seen` is the record as it stands when the press is made. The tests of `seen` itself read the page
// first and send what it showed (`readBefore()`, `expectHeldToPage()`).

type Input = Record<string, unknown>;

/** The one row a query answers, read past row security, or nothing. */
const rowOf = async (read: Parameters<typeof asMigrator<Input[]>>[0]) =>
  (await asMigrator(read))[0];

const seenNow: Readonly<Record<string, (input: Input) => Promise<unknown>>> = {
  'procurement.po.update': async ({ purchaseOrderId }) =>
    (await rowOf(
      (m) => m`
        select p.deliver_to_warehouse_id as "deliverToWarehouseId",
               p.expected_at::text as "expectedAt", p.notes,
               coalesce((select jsonb_agg(jsonb_build_object('itemId', l.item_id, 'qty', l.qty::text,
                                                             'unitRate', r.unit_rate::text)
                                          order by l.line_no)
                           from po_lines l left join po_line_rates r on r.po_line_id = l.id
                          where l.po_id = p.id), '[]'::jsonb) as lines
          from purchase_orders p where p.id = ${String(purchaseOrderId)}`,
    )) ?? { deliverToWarehouseId: purchaseOrderId, expectedAt: null, notes: null, lines: [] },
  'procurement.po.cancel': async ({ purchaseOrderId }) =>
    (await rowOf(
      (m) => m`select state from purchase_orders where id = ${String(purchaseOrderId)}`,
    )) ?? {
      state: 'draft',
    },
  'procurement.item_vendor.set': async ({ vendorId, itemId }) => {
    const link = await rowOf(
      (m) => m`
        select vendor_item_code as code, is_preferred as preferred from item_vendors
         where vendor_id = ${String(vendorId)} and item_id = ${String(itemId)}`,
    );
    const preferred = await rowOf(
      (m) => m`
        select v.id, v.name from item_vendors iv join vendors v on v.id = iv.vendor_id
         where iv.item_id = ${String(itemId)} and iv.is_preferred`,
    );
    return {
      supplies: link !== undefined,
      vendorItemCode: link?.code ?? null,
      isPreferred: link?.preferred ?? false,
      preferredVendor: preferred ?? null,
    };
  },
  'procurement.reorder_rule.set': async ({ entityId, itemId, warehouseId }) =>
    (await rowOf(
      (m) => m`
        select reorder_level::text as "reorderLevel", reorder_qty::text as "reorderQty"
          from reorder_rules where entity_id = ${Number(entityId)} and item_id = ${String(itemId)}
           and warehouse_id = ${String(warehouseId)}`,
    )) ?? { reorderLevel: null, reorderQty: null },
  'imports.job.map': async ({ jobId }) => ({ mapping: (await importOf(jobId)).mapping }),
  'imports.job.commit': (input) => importOf(input.jobId),
};

async function importOf(jobId: unknown): Promise<Input> {
  const job = await rowOf(
    (m) => m`
      select valid_rows - committed_rows as "readyRows", mapping_json as mapping
        from import_jobs where id = ${String(jobId)}`,
  );
  return job ?? { readyRows: 0, mapping: null };
}

/** The input with what its page shows now, for the commands above and the schedule's. */
export async function asShownNow(
  command: Parameters<typeof visitsShownNow>[0],
  input: unknown,
): Promise<unknown> {
  const facts = seenNow[command.name];
  if (facts === undefined) return visitsShownNow(command, input);
  if ('seen' in (input as Input)) return input;
  return { ...(input as Input), seen: await facts(input as Input) };
}
