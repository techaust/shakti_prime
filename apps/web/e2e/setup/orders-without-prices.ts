// The orders of `e2e/orders-without-prices.spec.ts`, written by the seed on the host as the table
// owner after the stock journeys, once per database: per journey project, in company 1 and the stock
// journey's godown, a confirmed order made from the accepted quote of a lead of the Lead Converter's,
// two of an item of its own, one held for it and one still to come, with a payment due before
// dispatch that is not in; and a confirmed order of a dealer's own, of one item held for it, which waits
// for nothing. Every name, number and amount is a test value for this journey alone.
import { newId } from '@shakti/contracts';
import { asMigrator, tierId } from '@shakti/db/testing';
import { PLAIN_ORDER_JOURNEY as j } from '../orders-without-prices-fixtures';
import { PROJECTS, STOCK_JOURNEY } from '../support/users';

export async function ensurePlainOrderJourneys(people: {
  executive: string;
  converter: string;
}): Promise<void> {
  const e = j.entityId;
  await asMigrator(async (m) => {
    const [bin] = await m<{ id: string; hubId: string }[]>`
      select b.id, w.id as "hubId" from bins b join warehouses w on w.id = b.warehouse_id
       where w.code = ${STOCK_JOURNEY.hub.code} and b.code = ${STOCK_JOURNEY.bins[0]}`;
    const [list] = await m<{ id: string }[]>`select id from price_lists order by id limit 1`;
    if (bin === undefined || list === undefined) {
      throw new Error('the stock journeys and a price list come first');
    }
    for (const project of PROJECTS) {
      const orderId = j.orders[project];
      const [made] = await m<{ id: string }[]>`select id from sales_orders where id = ${orderId}`;
      if (made !== undefined) continue;
      const item = j.item[project];
      const [account, site, rate, line] = [newId(), newId(), newId(), newId()];
      await m.begin(async (tx) => {
        await tx`insert into items (id, sku, name, category, hsn, unit)
          values (${item.id}, ${item.sku}, ${item.name}, 'pump', '8413', 'nos')`;
        await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref)
          values (${rate}, ${item.id}, 12.00, '2026-04-01', 'orders without prices journey')`;
        await tx`select set_config('app.user_id', ${people.executive}, true),
                        set_config('app.entity_ids', ${`{${String(e)}}`}, true),
                        set_config('app.permissions', 'inventory.stock.adjust:entity', true)`;
        await tx`select app.stock_move(${tx.json([
          {
            reason: 'adjust_gain',
            entity_id: e,
            item_id: item.id,
            to_bin_id: bin.id,
            qty: '1',
            unit_cost: '100.0000',
          },
        ])})`;
        await tx`insert into accounts (id, type, name, created_by)
          values (${account}, 'farm', ${j.customer[project]}, ${people.converter})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${newId()}, ${account}, ${e}, ${people.converter}, ${people.converter})`;
        await tx`insert into customer_sites (id, account_id, type, address, village, district, pin, created_by)
          values (${site}, ${account}, 'borewell', ${j.site.address}, ${j.site.village}, 'Jaipur',
                  ${j.site.pin}, ${people.converter})`;
        await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id,
                   owner_id, created_by)
          select ${j.leads[project]}, ${e}, ${account}, ${site}, st.pipeline_id, st.id,
                 ${people.converter}, ${people.converter}
            from pipeline_stages st join pipelines p on p.id = st.pipeline_id
           where p.key = 'farmer_pumps' and p.entity_id is null and st.kind = 'open'
           order by st.position limit 1`;
        await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, site_id,
                   tier_id, price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, state,
                   accepted_via, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
          values (${j.quotes[project]}, ${e}, ${j.quoteNo[project]}, '2098-99', ${j.leads[project]},
                  ${account}, ${site}, ${tierId('retail')}, ${list.id}, 'none', '08', 'intra',
                  now() + interval '15 days', 'accepted', 'whatsapp_reply', ${j.total}, 0, 0, 0, 0, 0,
                  ${j.total}, ${people.converter})`;
        await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id,
                   account_type, site_id, tier_id, place_of_supply_state, supply_kind, state, subtotal,
                   cgst, sgst, igst, tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
          values (${orderId}, ${e}, ${j.orderNo[project]}, '2098-99', ${j.quotes[project]},
                  ${j.leads[project]}, ${account}, 'farm', ${site}, ${tierId('retail')}, '08', 'intra',
                  'confirmed', ${j.total}, 0, 0, 0, 0, 0, ${j.total}, now(), ${people.executive},
                  ${people.converter})`;
        await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku,
                   description, unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value, cgst,
                   sgst, igst, line_total, qty_backordered)
          values (${line}, ${e}, ${orderId}, 1, ${item.id}, ${item.sku}, ${item.name}, 'nos', ${j.qty},
                  ${j.unitPrice}, '8413', ${rate}, 12.00, ${j.total}, 0, 0, 0, ${j.total}, 1)`;
        await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                   paid_amount, due_rule, state, created_by)
          values (${newId()}, ${e}, ${orderId}, 1, 'balance', 'Balance', ${j.due}, 0, 'before_dispatch',
                  'pending', ${people.executive})`;
        await tx`insert into reservation_needs (id, entity_id, sales_order_id, sales_order_line_id,
                   item_id, qty_needed, qty_backordered, queued_at)
          values (${newId()}, ${e}, ${orderId}, ${line}, ${item.id}, ${j.qty}, 1, now())`;
        await tx`insert into reservations (id, entity_id, sales_order_id, sales_order_line_id, item_id,
                   warehouse_id, bin_id, qty, state, expires_at, created_by)
          values (${newId()}, ${e}, ${orderId}, ${line}, ${item.id}, ${bin.hubId}, ${bin.id}, 1, 'active',
                  now() + interval '15 days', ${people.executive})`;
        await tx`update stock_balances set qty_reserved = qty_reserved + 1
                  where entity_id = ${e} and bin_id = ${bin.id} and item_id = ${item.id}`;
      });
    }
    const d = j.dealer;
    for (const project of PROJECTS) {
      const orderId = d.orders[project];
      const [made] = await m<{ id: string }[]>`select id from sales_orders where id = ${orderId}`;
      if (made !== undefined) continue;
      const item = d.item[project];
      const [account, site, rate, line] = [d.accounts[project], newId(), newId(), newId()];
      await m.begin(async (tx) => {
        // Before the stock's move, whose user may not make a customer a dealer.
        await tx`insert into accounts (id, type, name, created_by)
          values (${account}, 'dealer', ${d.customer[project]}, ${people.converter})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${newId()}, ${account}, ${e}, ${people.converter}, ${people.converter})`;
        await tx`insert into customer_sites (id, account_id, type, address, village, district, pin, created_by)
          values (${site}, ${account}, 'factory', ${j.site.address}, ${j.site.village}, 'Jaipur',
                  ${j.site.pin}, ${people.converter})`;
        await tx`insert into items (id, sku, name, category, hsn, unit)
          values (${item.id}, ${item.sku}, ${item.name}, 'pump', '8413', 'nos')`;
        await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref)
          values (${rate}, ${item.id}, 12.00, '2026-04-01', 'orders without prices journey')`;
        await tx`select set_config('app.user_id', ${people.executive}, true),
                        set_config('app.entity_ids', ${`{${String(e)}}`}, true),
                        set_config('app.permissions', 'inventory.stock.adjust:entity', true)`;
        await tx`select app.stock_move(${tx.json([
          {
            reason: 'adjust_gain',
            entity_id: e,
            item_id: item.id,
            to_bin_id: bin.id,
            qty: '1',
            unit_cost: '100.0000',
          },
        ])})`;
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                   tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                   tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
          values (${orderId}, ${e}, ${d.orderNo[project]}, '2098-99', ${account}, 'dealer', ${site},
                  ${tierId('dealer')}, '08', 'intra', 'confirmed', ${d.total}, 0, 0, 0, 0, 0,
                  ${d.total}, now(), ${people.executive}, ${people.converter})`;
        await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku,
                   description, unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value, cgst,
                   sgst, igst, line_total)
          values (${line}, ${e}, ${orderId}, 1, ${item.id}, ${item.sku}, ${item.name}, 'nos', 1,
                  ${d.total}, '8413', ${rate}, 12.00, ${d.total}, 0, 0, 0, ${d.total})`;
        // Paid whole: an order with no payment plan waits for one.
        await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                   paid_amount, due_rule, state, created_by)
          values (${newId()}, ${e}, ${orderId}, 1, 'full', 'Full payment', ${d.total}, ${d.total},
                  'before_dispatch', 'paid', ${people.executive})`;
        await tx`insert into reservation_needs (id, entity_id, sales_order_id, sales_order_line_id,
                   item_id, qty_needed, qty_backordered, queued_at)
          values (${newId()}, ${e}, ${orderId}, ${line}, ${item.id}, 1, 0, now())`;
        await tx`insert into reservations (id, entity_id, sales_order_id, sales_order_line_id, item_id,
                   warehouse_id, bin_id, qty, state, expires_at, created_by)
          values (${newId()}, ${e}, ${orderId}, ${line}, ${item.id}, ${bin.hubId}, ${bin.id}, 1, 'active',
                  now() + interval '15 days', ${people.executive})`;
        await tx`update stock_balances set qty_reserved = qty_reserved + 1
                  where entity_id = ${e} and bin_id = ${bin.id} and item_id = ${item.id}`;
      });
    }
  });
}
