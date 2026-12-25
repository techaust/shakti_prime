import { asMigrator } from '@shakti/db/testing';
import { asShownNow as visitsShownNow } from './schedule-shown';

// A press on a page opened just now, for the tests of a command's other rules:
// `seen` is the record as it stands when the press is made. The tests of `seen` itself read the page
// first and send what it showed (`readBefore()`, `expectHeldToPage()`).

type Input = Record<string, unknown>;

/** The one row a query answers, read past row security, or nothing. */
const rowOf = async (read: Parameters<typeof asMigrator<Input[]>>[0]) =>
  (await asMigrator(read))[0];

/** How the items of an order's lines are bought today, as its form shows it beside their boxes. */
async function packsOf(lines: unknown): Promise<unknown[]> {
  const ids = [...new Set((lines as { itemId: string }[] | undefined)?.map((l) => l.itemId) ?? [])];
  const rows = await asMigrator(
    (m) => m<{ itemId: string }[]>`
      select id as "itemId", coalesce(purchase_unit, unit) as unit,
             coalesce(purchase_unit_factor, 1)::numeric(12, 3)::text as factor
        from items where id = any (${ids}::uuid[])`,
  );
  // An item that is not there stands as one bought by the piece, for the command to refuse.
  return ids.map(
    (itemId) => rows.find((r) => r.itemId === itemId) ?? { itemId, unit: 'nos', factor: '1.000' },
  );
}

const seenNow: Readonly<Record<string, (input: Input) => Promise<unknown>>> = {
  'procurement.po.create': async ({ lines }) => ({ packs: await packsOf(lines) }),
  'procurement.quote.record': async ({ itemId }) => {
    const [pack] = await packsOf([{ itemId }]);
    const { unit, factor } = pack as { unit: string; factor: string };
    return { unit, factor };
  },
  'procurement.po.update': async ({ purchaseOrderId, lines: written }) => ({
    ...((await rowOf(
      (m) => m`
        select p.deliver_to_warehouse_id as "deliverToWarehouseId",
               p.expected_at::text as "expectedAt", p.notes,
               coalesce((select jsonb_agg(jsonb_build_object('itemId', l.item_id, 'qty', l.qty::text,
                                                             'purchaseUnit', l.purchase_unit,
                                                             'unitFactor', l.unit_factor::text,
                                                             'unitRate', r.unit_rate::text)
                                          order by l.line_no)
                           from po_lines l left join po_line_rates r on r.po_line_id = l.id
                          where l.po_id = p.id), '[]'::jsonb) as lines
          from purchase_orders p where p.id = ${String(purchaseOrderId)}`,
    )) ?? { deliverToWarehouseId: purchaseOrderId, expectedAt: null, notes: null, lines: [] }),
    packs: await packsOf(written),
  }),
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
      select j.valid_rows - j.committed_rows as "readyRows", j.mapping_json as mapping,
             (select count(*)::int from import_rows r
               where r.job_id = j.id and r.state = 'valid' and r.dedupe_json ->> 'linkedTo' is null
                 and (jsonb_array_length(coalesce(r.dedupe_json -> 'existing', '[]')) > 0
                      or r.dedupe_json ?| array['vendors', 'sameNameRowNo', 'enteredSince'])) as suggested
        from import_jobs j where j.id = ${String(jobId)}`,
  );
  return job ?? { readyRows: 0, mapping: null, suggested: 0 };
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
