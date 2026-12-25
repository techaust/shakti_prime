// R2's journey fixtures (`e2e/returns.spec.ts`), written by the seed on the host as the table owner
// after the dispatch journeys, per journey project, in the stock journeys' godown: its quarantine
// bin and its bin for leftover stock; a pump tracked by serial, a panel and a cable, with GST
// rates; a delivered dispatch of two pumps and three panels whose order is wholly dispatched (the
// pumps with the journeys' returns customer, as a delivery leaves them); a confirmed order of two
// panels held in the godown; a delivered dispatch of one panel whose order is wholly dispatched;
// and a posted receipt of five cables against a received purchase order, with the cables in the
// godown. A delivered dispatch is written as it stands after its delivery (the dispatch's own
// journeys cover how it got there). Every amount is a test value for the journeys alone.
import { newId } from '@shakti/contracts';
import { asMigrator, tierId } from '@shakti/db/testing';
import { PROJECTS, RETURNS_IDS, RETURNS_JOURNEY, STOCK_JOURNEY } from '../support/users';
import { PROCUREMENT_IDS } from './procurement';

type Sql = Parameters<Parameters<typeof asMigrator>[0]>[0];

const SEEDED_AT = '2026-04-01T10:00:00+05:30';
/** Before every other return, so the oldest is the first of these. */
const HISTORY_AT = '2026-03-01T10:00:00+05:30';

async function bin(m: Sql, hubId: string, kind: string, code: string, by: string): Promise<string> {
  const [found] = await m<{ id: string }[]>`
    select id from bins where warehouse_id = ${hubId} and code = ${code}`;
  if (found) return found.id;
  const id = newId();
  await m`insert into bins (id, warehouse_id, code, kind, created_by)
          values (${id}, ${hubId}, ${code}, ${kind}, ${by})`;
  return id;
}

/** Stock gained into a bin through the ledger, as the Executive would adjust it. */
async function gain(m: Sql, by: string, line: Record<string, unknown>): Promise<void> {
  await m.begin(async (tx) => {
    await tx`select set_config('app.user_id', ${by}, true),
                    set_config('app.entity_ids', ${`{${String(RETURNS_JOURNEY.entityId)}}`}, true),
                    set_config('app.permissions', 'inventory.stock.adjust:entity', true)`;
    await tx`select app.stock_move(${tx.json([
      {
        reason: 'adjust_gain',
        entity_id: RETURNS_JOURNEY.entityId,
        unit_cost: '100.0000',
        ...line,
      },
    ])})`;
  });
}

export async function ensureReturnsJourneys(executiveId: string): Promise<void> {
  const e = RETURNS_JOURNEY.entityId;
  await asMigrator(async (m) => {
    const [hub] = await m<{ id: string }[]>`
      select id from warehouses where code = ${STOCK_JOURNEY.hub.code}`;
    if (hub === undefined) throw new Error('the stock journeys make the godown first');
    const firstBin = await bin(m, hub.id, 'storage', STOCK_JOURNEY.bins[0], executiveId);
    await bin(m, hub.id, 'quarantine', RETURNS_JOURNEY.quarantineBin, executiveId);
    await bin(m, hub.id, 'surplus', RETURNS_JOURNEY.surplusBin, executiveId);
    await m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${RETURNS_IDS.account}, 'farm', ${RETURNS_JOURNEY.customer}, ${executiveId})
        on conflict (id) do nothing`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${RETURNS_IDS.link}, ${RETURNS_IDS.account}, ${e}, ${executiveId}, ${executiveId})
        on conflict (id) do nothing`;
      await tx`insert into customer_sites (id, account_id, type, village, district, pin, created_by)
        values (${RETURNS_IDS.site}, ${RETURNS_IDS.account}, 'borewell', 'Shahpura', 'Jaipur', '303103',
                ${executiveId})
        on conflict (id) do nothing`;
    });

    for (const project of PROJECTS) {
      const id = (n: number) => RETURNS_IDS.project(project, n);
      const [made] = await m<
        { n: number }[]
      >`select count(*)::int as n from items where id = ${id(0)}`;
      if ((made?.n ?? 0) > 0) continue;
      const pump = id(0);
      const panel = id(1);
      const cable = id(2);
      const photo = id(3);
      const starter = id(7);
      await m.begin(async (tx) => {
        await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, warranty_months) values
          (${pump}, ${RETURNS_JOURNEY.pump[project].sku}, ${RETURNS_JOURNEY.pump[project].name}, 'pump', '8413', 'nos', true, 24),
          (${panel}, ${RETURNS_JOURNEY.panel[project].sku}, ${RETURNS_JOURNEY.panel[project].name}, 'solar_module', '8541', 'nos', false, null),
          (${cable}, ${RETURNS_JOURNEY.cable[project].sku}, ${RETURNS_JOURNEY.cable[project].name}, 'cable', '8544', 'nos', false, null),
          (${starter}, ${RETURNS_JOURNEY.starter[project].sku}, ${RETURNS_JOURNEY.starter[project].name}, 'controller', '8536', 'nos', true, 24)`;
        await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref) values
          (${id(4)}, ${pump}, 12.00, '2026-04-01', 'journeys'),
          (${id(5)}, ${panel}, 12.00, '2026-04-01', 'journeys'),
          (${id(6)}, ${cable}, 18.00, '2026-04-01', 'journeys'),
          (${id(8)}, ${starter}, 18.00, '2026-04-01', 'journeys')`;
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                   status, created_by)
          values (${photo}, ${e}, 'arrival_photo', 'journeys', ${`journeys/returns-${project}`},
                  'arrival.jpg', 'image/jpeg', 1, ${'e'.repeat(64)}, 'ready', ${executiveId})`;
      });

      // The stock: two panels held for the reuse order, five cables from the receipt.
      await gain(m, executiveId, { item_id: panel, to_bin_id: firstBin, qty: '2' });
      await gain(m, executiveId, { item_id: cable, to_bin_id: firstBin, qty: '5' });

      await m.begin(async (tx) => {
        const tier = tierId('retail');
        const order = async (orderId: string, soNo: string, state: string, total: string) => {
          await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                     tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                     tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
            values (${orderId}, ${e}, ${soNo}, '2098-99', ${RETURNS_IDS.account}, 'farm', ${RETURNS_IDS.site},
                    ${tier}, '08', 'intra', ${state}, ${total}, 0, 0, 0, 0, 0, ${total}, now(),
                    ${executiveId}, ${executiveId})`;
          await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                     paid_amount, due_rule, state, created_by)
            values (${newId()}, ${e}, ${orderId}, 1, 'advance', 'Advance', ${total}, ${total},
                    'on_confirmation', 'paid', ${executiveId})`;
        };
        const line = async (
          orderId: string,
          position: number,
          itemId: string,
          qty: number,
          total: string,
        ) => {
          const lineId = newId();
          await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku,
                     description, unit, qty, unit_price, hsn, tax_rate_pct, tax_rate_id, taxable_value,
                     cgst, sgst, igst, line_total)
            select ${lineId}, ${e}, ${orderId}, ${position}, i.id, i.sku, i.name, 'nos', ${qty}, 0,
                   i.hsn, r.rate_pct, r.id, ${total}, 0, 0, 0, ${total}
              from items i join tax_rates r on r.item_id = i.id
             where i.id = ${itemId}`;
          await tx`insert into reservation_needs (id, entity_id, sales_order_id, sales_order_line_id,
                     item_id, qty_needed, qty_backordered, queued_at)
            values (${newId()}, ${e}, ${orderId}, ${lineId}, ${itemId}, ${qty}, 0, now())`;
          return lineId;
        };
        const delivered = async (
          dispatchId: string,
          no: number,
          orderId: string,
          lines: { lineId: string; itemId: string; qty: number; value: string }[],
        ) => {
          const total = lines.reduce((sum, l) => sum + Number(l.value), 0).toFixed(2);
          await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id,
                     state, consignment_value, departed_at, delivered_at, arrival_photo_file_id, created_by)
            values (${dispatchId}, ${e}, ${no}, 'delivery', ${orderId}, ${hub.id}, 'delivered', ${total},
                    now() - interval '2 days', now() - interval '1 day', ${photo}, ${executiveId})`;
          const ids: string[] = [];
          for (const [i, l] of lines.entries()) {
            const dl = newId();
            ids.push(dl);
            await tx`insert into dispatch_lines (id, entity_id, dispatch_id, position, sales_order_line_id,
                       item_id, qty, qty_picked, value, created_by)
              values (${dl}, ${e}, ${dispatchId}, ${i + 1}, ${l.lineId}, ${l.itemId}, ${l.qty}, ${l.qty},
                      ${l.value}, ${executiveId})`;
          }
          return ids;
        };

        // The first order: two pumps and a starter (with the customer, by serial) and three panels,
        // all delivered.
        const first = id(10);
        await order(first, RETURNS_JOURNEY.orderNo[project], 'dispatched', '25000.00');
        const pumpLine = await line(first, 1, pump, 2, '20000.00');
        const panelLine = await line(first, 2, panel, 3, '3000.00');
        const starterLine = await line(first, 3, starter, 1, '2000.00');
        const firstDispatch = id(11);
        const [pumpDl, , starterDl] = await delivered(
          firstDispatch,
          RETURNS_JOURNEY.dispatchNo[project],
          first,
          [
            { lineId: pumpLine, itemId: pump, qty: 2, value: '20000.00' },
            { lineId: panelLine, itemId: panel, qty: 3, value: '3000.00' },
            { lineId: starterLine, itemId: starter, qty: 1, value: '2000.00' },
          ],
        );
        const sold = [
          ...RETURNS_JOURNEY.serials[project].map((serialNo) => ({
            serialNo,
            itemId: pump,
            dispatchLine: pumpDl ?? '',
          })),
          {
            serialNo: RETURNS_JOURNEY.starterSerial[project],
            itemId: starter,
            dispatchLine: starterDl ?? '',
          },
        ];
        for (const [i, { serialNo, itemId, dispatchLine }] of sold.entries()) {
          const serial = id(20 + i);
          await tx`insert into serials (id, entity_id, item_id, serial_no, state, account_id, site_id,
                     delivered_at, warranty_until, created_by)
            values (${serial}, ${e}, ${itemId}, ${serialNo}, 'with_customer', ${RETURNS_IDS.account},
                    ${RETURNS_IDS.site}, now() - interval '1 day',
                    (now() at time zone 'Asia/Kolkata')::date + 730, ${executiveId})`;
          await tx`insert into dispatch_serials (id, entity_id, dispatch_id, dispatch_line_id, serial_id, created_by)
            values (${newId()}, ${e}, ${firstDispatch}, ${dispatchLine}, ${serial}, ${executiveId})`;
        }

        // The reuse order: two panels, confirmed, held in the godown's first bin.
        const reuse = id(12);
        await order(reuse, RETURNS_JOURNEY.reuseNo[project], 'confirmed', '2000.00');
        const reuseLine = await line(reuse, 1, panel, 2, '2000.00');
        await tx`insert into reservations (id, entity_id, sales_order_id, sales_order_line_id, item_id,
                   warehouse_id, bin_id, qty, state, expires_at, created_by)
          values (${newId()}, ${e}, ${reuse}, ${reuseLine}, ${panel}, ${hub.id}, ${firstBin}, 2,
                  'active', now() + interval '15 days', ${executiveId})`;
        await tx`update stock_balances set qty_reserved = qty_reserved + 2
                  where entity_id = ${e} and bin_id = ${firstBin} and item_id = ${panel}`;

        // The order wholly returned: one panel, delivered.
        const returned = id(13);
        await order(returned, RETURNS_JOURNEY.returnedNo[project], 'dispatched', '1000.00');
        const returnedLine = await line(returned, 1, panel, 1, '1000.00');
        await delivered(id(14), RETURNS_JOURNEY.returnedDispatchNo[project], returned, [
          { lineId: returnedLine, itemId: panel, qty: 1, value: '1000.00' },
        ]);

        // The receipt: five cables received in full against a received purchase order.
        const po = id(15);
        const poLine = id(16);
        const receipt = id(17);
        const receiptLine = id(18);
        await tx`insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id,
                   state, source, drafted_by, approved_by, approved_at, sent_at, sent_via,
                   vendor_state_code, place_of_supply_state_code, created_by, created_at, updated_at)
          values (${po}, ${e}, ${RETURNS_JOURNEY.poNo[project]}, ${PROCUREMENT_IDS.cables}, ${hub.id},
                  'received', 'manual', ${executiveId}, ${executiveId}, ${SEEDED_AT}, ${SEEDED_AT},
                  'by_hand', '08', '08', ${executiveId}, ${SEEDED_AT}, ${SEEDED_AT})`;
        await tx`insert into po_lines (id, po_id, entity_id, line_no, item_id, qty, purchase_unit, unit_factor,
                   qty_received, hsn, tax_rate_id, tax_rate_pct, created_by, created_at, updated_at)
          values (${poLine}, ${po}, ${e}, 1, ${cable}, 5, 'nos', 1, 5, '8544', ${id(6)}, 18.00,
                  ${executiveId}, ${SEEDED_AT}, ${SEEDED_AT})`;
        await tx`insert into po_line_rates (po_line_id, entity_id, unit_rate, amount, created_by)
          values (${poLine}, ${e}, 100, 500.00, ${executiveId})`;
        await tx`insert into goods_receipts (id, entity_id, grn_no, po_id, warehouse_id, state, received_at,
                   received_by, created_by)
          values (${receipt}, ${e}, ${RETURNS_JOURNEY.grnNo[project]}, ${po}, ${hub.id}, 'posted', now(),
                  ${executiveId}, ${executiveId})`;
        await tx`insert into goods_receipt_lines (id, receipt_id, entity_id, po_line_id, item_id, bin_id, qty,
                   stock_qty, is_serial_tracked, created_by)
          values (${receiptLine}, ${receipt}, ${e}, ${poLine}, ${cable}, ${firstBin}, 5, 5, false, ${executiveId})`;
        await tx`insert into goods_receipt_line_rates (receipt_line_id, entity_id, unit_rate)
          values (${receiptLine}, ${e}, 100)`;
      });
    }
    await ensureHistory(m, hub.id, executiveId);
  });
}

/**
 * Cancelled returns long past, more than one page of the Returns list, so a journey reaches the
 * oldest: of a transfer cancelled before it left, which no order or dispatch list shows.
 */
async function ensureHistory(m: Sql, hubId: string, by: string): Promise<void> {
  const e = RETURNS_JOURNEY.entityId;
  await m.begin(async (tx) => {
    const [made] = await tx`select 1 from dispatches where id = ${RETURNS_IDS.history}`;
    if (made !== undefined) return;
    await tx`insert into dispatches (id, entity_id, dispatch_no, kind, from_warehouse_id, to_warehouse_id,
               state, cancel_reason, created_by, created_at)
      select ${RETURNS_IDS.history}, ${e},
             (select coalesce(max(dispatch_no), 0) + 1 from dispatches where entity_id = ${e}),
             'transfer', ${hubId}, w.id, 'cancelled', 'Not needed', ${by}, ${HISTORY_AT}
        from warehouses w where w.id <> ${hubId} and w.kind = 'godown' order by w.code limit 1`;
    for (let n = 0; n < RETURNS_JOURNEY.historyReturns; n += 1) {
      await tx`insert into stock_returns (id, entity_id, return_no, kind, dispatch_id, warehouse_id, state,
                 reason, cancel_reason, cancelled_at, created_by, created_at)
        select ${RETURNS_IDS.historyReturn(n)}, ${e}, coalesce(max(return_no), 0) + 1, 'customer',
               ${RETURNS_IDS.history}, ${hubId}, 'cancelled', 'Journey return', 'Not needed',
               ${HISTORY_AT}::timestamptz, ${by}, ${HISTORY_AT}::timestamptz + ${n} * interval '1 minute'
          from stock_returns where entity_id = ${e}`;
    }
  });
}
