// J8 (docs/03-roadmap-appendix/phase4.md §8.1): solar modules picked on a dispatch of an order, for
// the suites that check the DCR serial gate without running the whole dispatch flow, written with
// the migrator connection. Each pick names a movement of its own into a hub's bin, as a pick does;
// the gate reads only the picks, their items and serials, and the bin's balance equals its
// movements. Values are test data, never copy.
import { newId } from '@shakti/contracts';
import { asMigrator } from './index';

export interface DcrModuleSpec {
  /** The item's DCR flag and ALMM reference, and whether it is tracked by serial. */
  isDcr: boolean;
  almmRef: string | null;
  tracked: boolean;
  /** The serials of a tracked module, each with its certificate number or none. */
  serials?: readonly { serialNo: string; certificateNo: string | null }[];
}

export interface DcrDispatchSpec {
  entityId: number;
  salesOrderId: string;
  kind?: 'delivery' | 'collect';
  state: 'ready' | 'in_transit' | 'delivered';
  createdBy: string;
  /** A unique tag of the run, for the hub's code and the items' SKUs. */
  tag: string;
  modules: readonly DcrModuleSpec[];
}

export interface DcrDispatchFixture {
  dispatchId: string;
  hubId: string;
  itemIds: string[];
  /** Each module's serials by serial number. */
  serialIds: Map<string, string>;
}

let made = 0;

/**
 * A dispatch of the order in the state given, from a hub of its own, its solar modules picked:
 * a tracked module by serial, an untracked one as a quantity of two.
 */
export async function dcrDispatch(spec: DcrDispatchSpec): Promise<DcrDispatchFixture> {
  made += 1;
  const code = `${spec.tag}${String(made)}`.toUpperCase();
  const hubId = newId();
  const binId = newId();
  const dispatchId = newId();
  const itemIds: string[] = [];
  const serialIds = new Map<string, string>();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
        values (${hubId}, ${`J8${code}`.slice(0, 20)}, ${`DCR hub ${code}`}, 'godown', '08', '302001', ${spec.createdBy})`;
      await tx`insert into bins (id, warehouse_id, code, kind, created_by)
        values (${binId}, ${hubId}, 'A1', 'storage', ${spec.createdBy})`;
      const departed = spec.state === 'ready' ? null : new Date();
      const photo = spec.state === 'delivered' ? newId() : null;
      if (photo !== null) {
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
          values (${photo}, ${spec.entityId}, 'arrival_photo', 'test', ${`test/${photo}`}, 'arrival.jpg',
                  'image/jpeg', 1, ${'e'.repeat(64)}, 'ready', ${spec.createdBy})`;
      }
      await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id, state,
                 consignment_value, departed_at, delivered_at, arrival_photo_file_id, created_by)
        values (${dispatchId}, ${spec.entityId},
                (select coalesce(max(d.dispatch_no), 0) + 1 from dispatches d where d.entity_id = ${spec.entityId}),
                ${spec.kind ?? 'delivery'}, ${spec.salesOrderId}, ${hubId}, ${spec.state}, 0.00,
                ${departed}, ${photo === null ? null : new Date()}, ${photo}, ${spec.createdBy})`;
      for (const [index, module] of spec.modules.entries()) {
        const itemId = newId();
        itemIds.push(itemId);
        await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, is_active, is_dcr, almm_ref)
          values (${itemId}, ${`J8-${code}-${String(index + 1)}`}, ${`DCR panel ${code} ${String(index + 1)}`},
                  'solar_module', '8541', 'nos', ${module.tracked}, true, ${module.isDcr}, ${module.almmRef})`;
        const lineId = newId();
        const serials = module.tracked ? (module.serials ?? []) : [];
        await tx`insert into dispatch_lines (id, entity_id, dispatch_id, position, item_id, qty, qty_picked, created_by)
          values (${lineId}, ${spec.entityId}, ${dispatchId}, ${index + 1}, ${itemId},
                  ${module.tracked ? Math.max(serials.length, 1) : 2},
                  ${module.tracked ? serials.length : 2}, ${spec.createdBy})`;
        const picks = module.tracked
          ? serials.map((s) => ({ serialNo: s.serialNo, certificateNo: s.certificateNo }))
          : [null];
        for (const pick of picks) {
          const serialId = pick === null ? null : newId();
          if (pick !== null && serialId !== null) {
            serialIds.set(pick.serialNo, serialId);
            // Made without its number, then given it, as the receipt writes it.
            await tx`insert into serials (id, entity_id, item_id, serial_no, state, bin_id, created_by, updated_by)
              values (${serialId}, ${spec.entityId}, ${itemId}, ${pick.serialNo},
                      ${spec.state === 'ready' ? 'picked' : spec.state === 'in_transit' ? 'in_transit' : 'with_customer'},
                      ${spec.state === 'ready' ? binId : null}, ${spec.createdBy}, ${spec.createdBy})`;
            if (pick.certificateNo !== null) {
              await tx`update serials set dcr_certificate_no = ${pick.certificateNo} where id = ${serialId}`;
            }
          }
          const movementId = newId();
          await tx`insert into stock_movements (id, entity_id, item_id, serial_id, to_bin_id, qty, reason, batch_id, moved_by)
            values (${movementId}, ${spec.entityId}, ${itemId}, ${serialId}, ${binId},
                    ${serialId === null ? 2 : 1}, 'adjust_gain', ${newId()}, ${spec.createdBy})`;
          await tx`insert into dispatch_picks (id, entity_id, dispatch_id, dispatch_line_id, item_id, from_bin_id,
                     serial_id, qty, movement_id, created_by)
            values (${newId()}, ${spec.entityId}, ${dispatchId}, ${lineId}, ${itemId}, ${binId}, ${serialId},
                    ${serialId === null ? 2 : 1}, ${movementId}, ${spec.createdBy})`;
        }
        // The bin's balance equals its movements, so the ledger's own check finds nothing.
        await tx`insert into stock_balances (id, entity_id, warehouse_id, bin_id, item_id, qty_on_hand)
          values (${newId()}, ${spec.entityId}, ${hubId}, ${binId}, ${itemId},
                  ${module.tracked ? serials.length : 2})`;
      }
    }),
  );
  return { dispatchId, hubId, itemIds, serialIds };
}

/**
 * Removes the dispatches of the orders given that `dcrDispatch()` made, with their hubs, items,
 * serials and movements (the ledger's rows are append-only, so with the triggers set aside).
 */
export async function removeDcrDispatches(salesOrderIds: readonly string[]): Promise<void> {
  if (salesOrderIds.length === 0) return;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const dispatches = await tx<{ id: string; hub: string; photo: string | null }[]>`
        select d.id, d.from_warehouse_id as hub, d.arrival_photo_file_id as photo
          from dispatches d
          join warehouses w on w.id = d.from_warehouse_id and w.code like 'J8%'
         where d.sales_order_id = any (${salesOrderIds as string[]}::uuid[])`;
      const ids = dispatches.map((d) => d.id);
      if (ids.length === 0) return;
      const items = await tx<{ id: string }[]>`
        select distinct item_id as id from dispatch_picks where dispatch_id = any (${ids}::uuid[])`;
      const itemIds = items.map((i) => i.id);
      await tx`delete from dispatch_picks where dispatch_id = any (${ids}::uuid[])`;
      await tx`delete from dispatch_lines where dispatch_id = any (${ids}::uuid[])`;
      await tx`delete from dispatches where id = any (${ids}::uuid[])`;
      await tx`delete from stock_balances where item_id = any (${itemIds}::uuid[])`;
      await tx`delete from stock_movements where item_id = any (${itemIds}::uuid[])`;
      await tx`delete from serials where item_id = any (${itemIds}::uuid[])`;
      await tx`delete from items where id = any (${itemIds}::uuid[])`;
      const photos = dispatches.flatMap((d) => (d.photo === null ? [] : [d.photo]));
      await tx`delete from files where id = any (${photos}::uuid[])`;
      const hubs = dispatches.map((d) => d.hub);
      await tx`delete from bins where warehouse_id = any (${hubs}::uuid[])`;
      await tx`delete from warehouses where id = any (${hubs}::uuid[])`;
    }),
  );
}
