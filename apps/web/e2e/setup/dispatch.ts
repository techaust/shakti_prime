// D2's journey fixtures (`e2e/dispatch.spec.ts`), written by the seed on the host as the table
// owner after the stock journeys: a second godown with its storage, receiving and dispatch bins; a
// pump tracked by serial and a panel, with GST rates; per journey project, stock gained through the
// ledger (as an Executive would adjust it) and two confirmed orders of the journeys' dispatch
// customer whose stock is held for them: one in the stock journey's godown above the e-way bill
// threshold, one split across the two godowns. Its payments are planned and the one due on
// confirmation paid, so FN1's gate is clear. Every amount here is a test value for the journeys
// alone, never a client figure.
import { newId } from '@shakti/contracts';
import { asMigrator, tierId } from '@shakti/db/testing';
import { DISPATCH_IDS, DISPATCH_JOURNEY, PROJECTS, STOCK_JOURNEY } from '../support/users';

type Sql = Parameters<Parameters<typeof asMigrator>[0]>[0];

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
                    set_config('app.entity_ids', ${`{${String(DISPATCH_JOURNEY.entityId)}}`}, true),
                    set_config('app.permissions', 'inventory.stock.adjust:entity', true)`;
    await tx`select app.stock_move(${tx.json([
      {
        reason: 'adjust_gain',
        entity_id: DISPATCH_JOURNEY.entityId,
        unit_cost: '100.0000',
        ...line,
      },
    ])})`;
  });
}

export async function ensureDispatchJourneys(executiveId: string): Promise<void> {
  const e = DISPATCH_JOURNEY.entityId;
  const ids = DISPATCH_IDS;
  await asMigrator(async (m) => {
    const [hub] = await m<{ id: string }[]>`
      select id from warehouses where code = ${STOCK_JOURNEY.hub.code}`;
    if (hub === undefined) throw new Error('the stock journeys make the godown first');
    const firstBin = await bin(m, hub.id, 'storage', STOCK_JOURNEY.bins[0], executiveId);
    let [second] = await m<{ id: string }[]>`
      select id from warehouses where code = ${DISPATCH_JOURNEY.secondHub.code}`;
    if (second === undefined) {
      second = { id: newId() };
      await m`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
              values (${second.id}, ${DISPATCH_JOURNEY.secondHub.code}, ${DISPATCH_JOURNEY.secondHub.name},
                      'godown', '08', '302023', ${executiveId})`;
    }
    await bin(m, second.id, 'receiving', 'RECEIVING', executiveId);
    await bin(m, second.id, 'dispatch', 'DISPATCH', executiveId);
    const secondBin = await bin(
      m,
      second.id,
      'storage',
      DISPATCH_JOURNEY.secondHub.bin,
      executiveId,
    );

    await m.begin(async (tx) => {
      await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, warranty_months) values
        (${ids.pump}, ${DISPATCH_JOURNEY.pump.sku}, ${DISPATCH_JOURNEY.pump.name}, 'pump', '8413', 'nos', true, 24),
        (${ids.panel}, ${DISPATCH_JOURNEY.panel.sku}, ${DISPATCH_JOURNEY.panel.name}, 'solar_module', '8541', 'nos', false, null)
        on conflict (id) do nothing`;
      await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref) values
        (${ids.pumpRate}, ${ids.pump}, 12.00, '2026-04-01', 'journeys'),
        (${ids.panelRate}, ${ids.panel}, 12.00, '2026-04-01', 'journeys')
        on conflict (id) do nothing`;
      await tx`insert into accounts (id, type, name, created_by)
        values (${ids.account}, 'farm', ${DISPATCH_JOURNEY.customer}, ${executiveId})
        on conflict (id) do nothing`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${ids.link}, ${ids.account}, ${e}, ${executiveId}, ${executiveId})
        on conflict (id) do nothing`;
      await tx`insert into customer_sites (id, account_id, type, village, district, pin, created_by)
        values (${ids.site}, ${ids.account}, 'borewell', ${DISPATCH_JOURNEY.village}, 'Jaipur', '303702', ${executiveId})
        on conflict (id) do nothing`;
    });

    for (const project of PROJECTS) {
      const orderId = ids.orders[project];
      const splitId = ids.splits[project];
      const [made] = await m<{ n: number }[]>`
        select count(*)::int as n from sales_orders where id in (${orderId}, ${splitId})`;
      if ((made?.n ?? 0) === 2) continue;
      // The stock: the pump's serial and three panels in the first godown, one in the second.
      await gain(m, executiveId, {
        item_id: ids.pump,
        to_bin_id: firstBin,
        qty: '1',
        serial_no: DISPATCH_JOURNEY.serial[project],
      });
      await gain(m, executiveId, { item_id: ids.panel, to_bin_id: firstBin, qty: '3' });
      await gain(m, executiveId, { item_id: ids.panel, to_bin_id: secondBin, qty: '1' });

      await m.begin(async (tx) => {
        const tier = tierId('retail');
        const order = async (id: string, soNo: string, total: string) => {
          await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                     tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                     tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
            values (${id}, ${e}, ${soNo}, '2098-99', ${ids.account}, 'farm', ${ids.site}, ${tier}, '08',
                    'intra', 'confirmed', ${total}, 0, 0, 0, 0, 0, ${total}, now(), ${executiveId},
                    ${executiveId})`;
          await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                     paid_amount, due_rule, state, created_by)
            values (${newId()}, ${e}, ${id}, 1, 'advance', 'Advance', ${total}, ${total},
                    'on_confirmation', 'paid', ${executiveId})`;
        };
        const line = async (
          orderId: string,
          position: number,
          itemId: string,
          sku: string,
          description: string,
          qty: number,
          total: string,
        ) => {
          const lineId = newId();
          await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku,
                     description, unit, qty, unit_price, hsn, tax_rate_pct, tax_rate_id, taxable_value,
                     cgst, sgst, igst, line_total)
            select ${lineId}, ${e}, ${orderId}, ${position}, ${itemId}, ${sku}, ${description}, 'nos',
                   ${qty}, 0, i.hsn, 12.00, r.id, ${total}, 0, 0, 0, ${total}
              from items i
              join tax_rates r on r.item_id = i.id
             where i.id = ${itemId}`;
          await tx`insert into reservation_needs (id, entity_id, sales_order_id, sales_order_line_id,
                     item_id, qty_needed, qty_backordered, queued_at)
            values (${newId()}, ${e}, ${orderId}, ${lineId}, ${itemId}, ${qty}, 0, now())`;
          return lineId;
        };
        const hold = async (
          orderId: string,
          lineId: string,
          itemId: string,
          hubId: string,
          binId: string,
          qty: number,
        ) => {
          await tx`insert into reservations (id, entity_id, sales_order_id, sales_order_line_id, item_id,
                     warehouse_id, bin_id, qty, state, expires_at, created_by)
            values (${newId()}, ${e}, ${orderId}, ${lineId}, ${itemId}, ${hubId}, ${binId}, ${qty},
                    'active', now() + interval '15 days', ${executiveId})`;
          await tx`update stock_balances set qty_reserved = qty_reserved + ${qty}
                    where entity_id = ${e} and bin_id = ${binId} and item_id = ${itemId}`;
        };
        // Above the threshold: a pump at ₹60,000 and two panels at ₹8,000, with GST.
        await order(orderId, DISPATCH_JOURNEY.orderNo[project], '68000.00');
        const pumpLine = await line(
          orderId,
          1,
          ids.pump,
          DISPATCH_JOURNEY.pump.sku,
          DISPATCH_JOURNEY.pump.name,
          1,
          '60000.00',
        );
        const panelLine = await line(
          orderId,
          2,
          ids.panel,
          DISPATCH_JOURNEY.panel.sku,
          DISPATCH_JOURNEY.panel.name,
          2,
          '8000.00',
        );
        await hold(orderId, pumpLine, ids.pump, hub.id, firstBin, 1);
        await hold(orderId, panelLine, ids.panel, hub.id, firstBin, 2);
        // The split: two panels, one held in each godown.
        await order(splitId, DISPATCH_JOURNEY.splitNo[project], '9000.00');
        const splitLine = await line(
          splitId,
          1,
          ids.panel,
          DISPATCH_JOURNEY.panel.sku,
          DISPATCH_JOURNEY.panel.name,
          2,
          '9000.00',
        );
        await hold(splitId, splitLine, ids.panel, hub.id, firstBin, 1);
        await hold(splitId, splitLine, ids.panel, second.id, secondBin, 1);
      });
    }
  });
}
