// H4's Inventory home journeys (`e2e/inventory-home.spec.ts`), written by the seed on the host as
// the table owner: per project a godown of company 1 with two storage bins and a quarantine bin, a
// cable and a serial-tracked pump, a reorder rule the cable is below, and a live count of the first
// bin, put back each run to the same state through the ledger's own definer. Every quantity here
// is a test value for these journeys alone.
import { newId } from '@shakti/contracts';
import { asMigrator } from '@shakti/db/testing';
import { INVENTORY_HOME_JOURNEY, PROJECTS } from '../support/users';

type Sql = Parameters<Parameters<typeof asMigrator>[0]>[0];

const J = INVENTORY_HOME_JOURNEY;

async function ensureHub(m: Sql, code: string, name: string, by: string): Promise<string> {
  const [hub] = await m<{ id: string }[]>`select id from warehouses where code = ${code}`;
  if (hub) return hub.id;
  const id = newId();
  await m`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
          values (${id}, ${code}, ${name}, 'godown', '08', '302022', ${by})`;
  await m`insert into bins (id, warehouse_id, code, kind, created_by) values
          (${newId()}, ${id}, 'RECEIVING', 'receiving', ${by}),
          (${newId()}, ${id}, 'DISPATCH', 'dispatch', ${by})`;
  return id;
}

async function ensureBin(
  m: Sql,
  hubId: string,
  code: string,
  kind: 'storage' | 'quarantine',
  by: string,
): Promise<string> {
  const [bin] = await m<{ id: string }[]>`
    select id from bins where warehouse_id = ${hubId} and code = ${code}`;
  if (bin) return bin.id;
  const id = newId();
  await m`insert into bins (id, warehouse_id, code, kind, created_by)
          values (${id}, ${hubId}, ${code}, ${kind}, ${by})`;
  return id;
}

async function ensureItem(
  m: Sql,
  item: { sku: string; name: string; tracked: boolean },
): Promise<string> {
  const [found] = await m<{ id: string }[]>`select id from items where sku = ${item.sku}`;
  if (found) return found.id;
  const id = newId();
  await m`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked)
          values (${id}, ${item.sku}, ${item.name}, ${item.tracked ? 'pump' : 'cable'},
                  ${item.tracked ? '8413' : '8544'}, ${item.tracked ? 'nos' : 'metre'}, ${item.tracked})`;
  return id;
}

/** Posts movements through the ledger's definer, as an Executive adjusting stock would. */
async function move(m: Sql, executiveId: string, lines: Record<string, unknown>[]): Promise<void> {
  if (lines.length === 0) return;
  await m.begin(async (tx) => {
    await tx`select set_config('app.user_id', ${executiveId}, true),
                    set_config('app.entity_ids', ${`{${String(J.entityId)}}`}, true),
                    set_config('app.permissions', 'inventory.stock.adjust:entity,inventory.stock.move:entity', true)`;
    await tx`select app.stock_move(${tx.json(lines)})`;
  });
}

/** Makes the home journeys' shelves, rule and live count, and puts them back as each run starts. */
export async function ensureInventoryHomeJourneys(executiveId: string): Promise<void> {
  const entityId = J.entityId;
  await asMigrator(async (m) => {
    for (const project of PROJECTS) {
      const spec = J.projects[project];
      const hub = await ensureHub(m, spec.hub.code, spec.hub.name, executiveId);
      const bins = {
        counted: await ensureBin(m, hub, J.bins.counted, 'storage', executiveId),
        open: await ensureBin(m, hub, J.bins.open, 'storage', executiveId),
        quarantine: await ensureBin(m, hub, J.bins.quarantine, 'quarantine', executiveId),
      };
      const cable = await ensureItem(m, { ...spec.cable, tracked: false });
      const pump = await ensureItem(m, { ...spec.pump, tracked: true });

      // Any live count of the hub is ended first, so the stock can be put back; the guard asks
      // for a person's grant, which the table owner is not.
      await m.begin(async (tx) => {
        await tx`alter table stock_counts disable trigger stock_counts_guard`;
        await tx`update stock_counts
                    set state = 'cancelled', state_changed_at = now(), cancelled_at = now(),
                        cancelled_by = ${executiveId}, cancel_reason = 'Journey run ended'
                  where entity_id = ${entityId} and warehouse_id = ${hub}
                    and state in ('open', 'counting', 'review')`;
        await tx`alter table stock_counts enable trigger stock_counts_guard`;
      });

      // The cable: the starting metres in each bin, by a gain or a loss of the difference.
      const lines: Record<string, unknown>[] = [];
      for (const key of ['counted', 'open', 'quarantine'] as const) {
        const [held] = await m<{ q: string }[]>`
          select coalesce(sum(qty_on_hand), 0)::text as q from stock_balances
           where entity_id = ${entityId} and item_id = ${cable} and bin_id = ${bins[key]}`;
        const diff = J.cableQty[key] - Number(held?.q ?? '0');
        if (diff > 0) {
          lines.push({
            reason: 'adjust_gain',
            entity_id: entityId,
            item_id: cable,
            to_bin_id: bins[key],
            qty: String(diff),
            unit_cost: '42.0000',
            note: 'Journey home stock',
          });
        } else if (diff < 0) {
          lines.push({
            reason: 'adjust_loss',
            entity_id: entityId,
            item_id: cable,
            from_bin_id: bins[key],
            qty: String(-diff),
            note: 'Journey home stock',
          });
        }
      }
      // The pump's serial, in the second bin.
      const [serial] = await m<{ id: string; state: string; binId: string | null }[]>`
        select id, state, bin_id as "binId" from serials
         where item_id = ${pump} and lower(serial_no) = lower(${spec.serial})`;
      if (serial === undefined) {
        lines.push({
          reason: 'adjust_gain',
          entity_id: entityId,
          item_id: pump,
          serial_no: spec.serial,
          to_bin_id: bins.open,
          qty: '1',
          unit_cost: '18500.0000',
          note: 'Journey home stock',
        });
      }
      await move(m, executiveId, lines);

      await m`insert into reorder_rules (id, entity_id, item_id, warehouse_id, reorder_level, reorder_qty, created_by)
              values (${newId()}, ${entityId}, ${cable}, ${hub}, ${J.reorderLevel}, 200, ${executiveId})
              on conflict (entity_id, item_id, warehouse_id) do nothing`;
      // A live count of the first bin, for the Store Manager's journey.
      await m.begin(async (tx) => {
        await tx`alter table stock_counts disable trigger stock_counts_guard`;
        await tx`insert into stock_counts (id, entity_id, warehouse_id, scope, scope_bin_ids, state, started_by)
                 values (${newId()}, ${entityId}, ${hub}, 'bins', ${[bins.counted]}::uuid[], 'open', ${executiveId})`;
        await tx`alter table stock_counts enable trigger stock_counts_guard`;
      });
    }
  });
}
