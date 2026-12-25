// The rooftop kit that goes out in parts (`e2e/kit-in-parts.spec.ts`), written by the seed as the
// table owner after the stock journeys: three items, their kit and an old price list of the retail
// tier with the parts' prices; then, per journey project, stock gained through the ledger and two
// confirmed orders whose stock is held in the stock journeys' godown and whose payment is in. The
// orders are made after the prices, as the values are worked out from the prices of that day. The
// amounts are test values for the journeys alone.
import { newId } from '@shakti/contracts';
import { asMigrator, tierId } from '@shakti/db/testing';
import { KIT_JOURNEY, KIT_SENDINGS } from '../kit-in-parts-fixtures';
import { PROJECTS, STOCK_JOURNEY } from '../support/users';

export async function ensureKitInPartsJourneys(executiveId: string): Promise<void> {
  const k = KIT_JOURNEY;
  const e = k.entityId;
  const parts = Object.values(k.parts);
  await asMigrator(async (m) => {
    const [bin] = await m<{ id: string; hubId: string }[]>`
      select b.id, b.warehouse_id as "hubId" from bins b join warehouses w on w.id = b.warehouse_id
       where w.code = ${STOCK_JOURNEY.hub.code} and b.code = ${STOCK_JOURNEY.bins[0]}`;
    if (bin === undefined) throw new Error('the dispatch journeys make the bin first');
    await m.begin(async (tx) => {
      for (const part of parts) {
        await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked)
          values (${part.id}, ${part.sku}, ${part.name}, 'other', '8541', 'nos',
                  ${part === k.parts.inverter})
          on conflict (id) do nothing`;
      }
      await tx`insert into kits (id, sku, name) values (${k.kit.id}, ${k.kit.sku}, ${k.kit.name})
        on conflict (id) do nothing`;
      // An archived list prices no new quote, and the orders sold from it keep their prices.
      await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, effective_to,
                 archived_at, created_by)
        values (${k.priceList}, ${tierId('retail')}, ${e}, 9001, '2020-04-01', '2020-04-02', now(),
                ${executiveId})
        on conflict (id) do nothing`;
      for (const part of parts) {
        await tx`insert into kit_components (id, kit_id, item_id, qty)
          values (${newId()}, ${k.kit.id}, ${part.id}, ${part.qty})
          on conflict (kit_id, item_id) do nothing`;
        await tx`insert into price_list_items (id, price_list_id, item_id, price, created_by)
          values (${newId()}, ${k.priceList}, ${part.id}, ${part.price}, ${executiveId})
          on conflict (price_list_id, item_id) do nothing`;
      }
      await tx`insert into accounts (id, type, name, created_by)
        values (${k.account}, 'farm', ${k.customer}, ${executiveId}) on conflict (id) do nothing`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${k.link}, ${k.account}, ${e}, ${executiveId}, ${executiveId})
        on conflict (id) do nothing`;
      await tx`insert into customer_sites (id, account_id, type, village, district, pin, created_by)
        values (${k.site}, ${k.account}, 'rooftop', 'Bagru', 'Jaipur', '303007', ${executiveId})
        on conflict (id) do nothing`;
    });
    for (const sent of PROJECTS.flatMap((project) => [...KIT_SENDINGS[project]])) {
      const [made] = await m`select 1 from sales_orders where id = ${sent.orderId}`;
      if (made !== undefined) continue;
      await m.begin(async (tx) => {
        await tx`select set_config('app.user_id', ${executiveId}, true),
                        set_config('app.entity_ids', ${`{${String(e)}}`}, true),
                        set_config('app.permissions', 'inventory.stock.adjust:entity', true)`;
        await tx`select app.stock_move(${tx.json(
          parts.map((part) => ({
            reason: 'adjust_gain',
            entity_id: e,
            unit_cost: '100.0000',
            item_id: part.id,
            to_bin_id: bin.id,
            qty: String(part.qty),
            ...(part === k.parts.inverter ? { serial_no: sent.serial } : {}),
          })),
        )})`;
      });
      await m.begin(async (tx) => {
        const lineId = newId();
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                   tier_id, price_list_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst,
                   igst, tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
          values (${sent.orderId}, ${e}, ${sent.soNo}, '2098-99', ${k.account}, 'farm', ${k.site},
                  ${tierId('retail')}, ${k.priceList}, '08', 'intra', 'confirmed', ${k.total}, 0, 0, 0, 0, 0,
                  ${k.total}, now(), ${executiveId}, ${executiveId})`;
        await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                   paid_amount, due_rule, state, created_by)
          values (${newId()}, ${e}, ${sent.orderId}, 1, 'advance', 'Advance', ${k.total}, ${k.total},
                  'on_confirmation', 'paid', ${executiveId})`;
        await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, kit_id, sku,
                   description, unit, qty, unit_price, hsn, tax_rate_pct, tax_rate_id, taxable_value, cgst,
                   sgst, igst, line_total)
          select ${lineId}, ${e}, ${sent.orderId}, 1, ${k.kit.id}, ${k.kit.sku}, ${k.kit.name}, 'set', 1, 0,
                 '8541', 12.00, r.id, ${k.total}, 0, 0, 0, ${k.total}
            from tax_rates r order by r.id limit 1`;
        for (const part of parts) {
          await tx`insert into reservation_needs (id, entity_id, sales_order_id, sales_order_line_id,
                     item_id, qty_needed, qty_backordered, queued_at)
            values (${newId()}, ${e}, ${sent.orderId}, ${lineId}, ${part.id}, ${part.qty}, 0, now())`;
          await tx`insert into reservations (id, entity_id, sales_order_id, sales_order_line_id, item_id,
                     warehouse_id, bin_id, qty, state, expires_at, created_by)
            values (${newId()}, ${e}, ${sent.orderId}, ${lineId}, ${part.id}, ${bin.hubId}, ${bin.id},
                    ${part.qty}, 'active', now() + interval '15 days', ${executiveId})`;
          await tx`update stock_balances set qty_reserved = qty_reserved + ${part.qty}
                    where entity_id = ${e} and bin_id = ${bin.id} and item_id = ${part.id}`;
        }
      });
    }
  });
}
