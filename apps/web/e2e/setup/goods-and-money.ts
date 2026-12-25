// The fixtures of `e2e/goods-and-money.spec.ts`, written by the seed on the host as the table owner
// once per database, in Shakti Motor Pumps and the stock journeys' godown, per journey project:
// - a dealer's order of two pumps on credit, each on a dispatch of its own and both delivered, with
//   the two invoices, the credit note and the receipt of it waiting in Tally work;
// - a farmer's confirmed order whose advance is due, with a receipt of a part of it;
// - a farmer's confirmed order of a kit: its panel held in the godown, its pump waited for, the
//   advance paid and the balance due before the goods leave.
// A delivery is written as it stands after it (the dispatch's own journeys cover how it got there).
// Every name, number and amount is a test value for these journeys alone, never client data.
import { newId } from '@shakti/contracts';
import { asMigrator, tierId } from '@shakti/db/testing';
import { GOODS_ID, GOODS_JOURNEY as g } from '../goods-and-money-fixtures';
import { PROJECTS, STOCK_JOURNEY } from '../support/users';
import { CONNECTOR_ID } from './reconciliation';

type Sql = Parameters<Parameters<typeof asMigrator>[0]>[0];
type Tx = Parameters<Parameters<Sql['begin']>[1]>[0];

const COMPANY = g.entityId;
const TALLY_COMPANY = 'Shakti Motor Pumps journeys';

interface Goods {
  item?: string;
  kit?: string;
  sku: string;
  name: string;
  qty: number;
}

export async function ensureGoodsAndMoneyJourneys(executiveId: string): Promise<void> {
  await asMigrator(async (m) => {
    const [hub] = await m<{ id: string; bin: string }[]>`
      select w.id, b.id as bin from warehouses w join bins b on b.warehouse_id = w.id
       where w.code = ${STOCK_JOURNEY.hub.code} and b.code = ${STOCK_JOURNEY.bins[0]}`;
    if (hub === undefined) throw new Error('the stock journeys make the godown first');
    const [photo] = await m<{ id: string }[]>`
      insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                         status, created_by)
      values (${GOODS_ID(6)}, ${COMPANY}, 'arrival_photo', 'journeys', 'journeys/goods-and-money',
              'arrival.jpg', 'image/jpeg', 1, ${'e'.repeat(64)}, 'ready', ${executiveId})
      on conflict (id) do nothing returning id`;
    // Made already, by an earlier run on this database.
    if (photo === undefined) return;
    await m.begin(async (tx) => {
      for (const item of [g.pump, g.panel]) {
        await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked)
          values (${item.id}, ${item.sku}, ${item.name},
                  ${item === g.pump ? 'pump' : 'controller'}, '8413', 'nos', false)`;
        await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref)
          values (${item.rate}, ${item.id}, 12.00, '2026-04-01', 'journeys')`;
      }
      await tx`insert into kits (id, sku, name, created_by)
        values (${g.kit.id}, ${g.kit.sku}, ${g.kit.name}, ${executiveId})`;
      await tx`insert into kit_components (id, kit_id, item_id, qty, created_by)
        values (${newId()}, ${g.kit.id}, ${g.pump.id}, 1, ${executiveId}),
               (${newId()}, ${g.kit.id}, ${g.panel.id}, 1, ${executiveId})`;
    });
    // One panel for each project's kit.
    await m.begin(async (tx) => {
      await tx`select set_config('app.user_id', ${executiveId}, true),
                      set_config('app.entity_ids', ${`{${String(COMPANY)}}`}, true),
                      set_config('app.permissions', 'inventory.stock.adjust:entity', true)`;
      await tx`select app.stock_move(${tx.json([
        {
          reason: 'adjust_gain',
          entity_id: COMPANY,
          unit_cost: '100.0000',
          item_id: g.panel.id,
          to_bin_id: hub.bin,
          qty: String(PROJECTS.length),
        },
      ])})`;
    });
    for (const [i, project] of PROJECTS.entries()) {
      await m.begin(async (tx) => {
        const customer = async (account: string, name: string, type: 'dealer' | 'farm') => {
          const tier = type === 'dealer' ? tierId('dealer') : tierId('retail');
          await tx`insert into accounts (id, type, name, tier_id, created_by)
            values (${account}, ${type}, ${name}, ${tier}, ${executiveId})`;
          await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
            values (${newId()}, ${account}, ${COMPANY}, ${executiveId}, ${executiveId})`;
          const site = newId();
          await tx`insert into customer_sites (id, account_id, type, village, district, pin, created_by)
            values (${site}, ${account}, 'borewell', 'Shahpura', 'Jaipur', '303103', ${executiveId})`;
          return { account, site, type, tier };
        };
        const order = async (
          orderId: string,
          soNo: string,
          of: Awaited<ReturnType<typeof customer>>,
          state: 'confirmed' | 'dispatched',
          total: string,
          goods: Goods,
        ): Promise<string> => {
          await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                     tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                     tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
            values (${orderId}, ${COMPANY}, ${soNo}, '2098-99', ${of.account}, ${of.type}, ${of.site},
                    ${of.tier}, '08', 'intra', ${state}, ${total}, 0, 0, 0, 0, 0, ${total}, now(),
                    ${executiveId}, ${executiveId})`;
          const lineId = newId();
          await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, kit_id,
                     sku, description, unit, qty, unit_price, hsn, tax_rate_pct, tax_rate_id,
                     taxable_value, cgst, sgst, igst, line_total)
            values (${lineId}, ${COMPANY}, ${orderId}, 1, ${goods.item ?? null}, ${goods.kit ?? null},
                    ${goods.sku}, ${goods.name}, 'nos', ${goods.qty}, 0, '8413', 12.00, ${g.pump.rate},
                    ${total}, 0, 0, 0, ${total})`;
          return lineId;
        };
        const need = (
          orderId: string,
          lineId: string,
          itemId: string,
          qty: number,
          waits: number,
        ) =>
          tx`insert into reservation_needs (id, entity_id, sales_order_id, sales_order_line_id,
                     item_id, qty_needed, qty_backordered, queued_at)
             values (${newId()}, ${COMPANY}, ${orderId}, ${lineId}, ${itemId}, ${qty}, ${waits}, now())`;
        const payment = (orderId: string, seq: number, row: Record<string, unknown>) =>
          tx`insert into payment_milestones ${tx({
            id: newId(),
            entity_id: COMPANY,
            sales_order_id: orderId,
            seq,
            created_by: executiveId,
            ...row,
          })}`;

        // The dealer's two pumps, one on each dispatch, both with him.
        const d = g.dealer;
        const dealer = await customer(d.account[project], d.name, 'dealer');
        const sold = d.order[project];
        const total = (2 * Number(d.each)).toFixed(2);
        const soldLine = await order(sold, d.soNo[project], dealer, 'dispatched', total, {
          item: g.pump.id,
          sku: g.pump.sku,
          name: g.pump.name,
          qty: 2,
        });
        await need(sold, soldLine, g.pump.id, 2, 0);
        await payment(sold, 1, {
          key: 'credit',
          label: 'On credit',
          amount: total,
          due_rule: 'days_after_invoice',
          due_days: 30,
          state: 'pending',
        });
        for (const [half, dispatchId] of [d.dispatch[project], newId()].entries()) {
          await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id,
                     from_warehouse_id, state, consignment_value, departed_at, delivered_at,
                     arrival_photo_file_id, created_by)
            values (${dispatchId}, ${COMPANY}, ${70_000 + i * 2 + half}, 'delivery', ${sold}, ${hub.id},
                    'delivered', ${d.each}, now() - interval '2 days', now() - interval '1 day',
                    ${photo.id}, ${executiveId})`;
          await tx`insert into dispatch_lines (id, entity_id, dispatch_id, position, sales_order_line_id,
                     item_id, qty, qty_picked, value, created_by)
            values (${newId()}, ${COMPANY}, ${dispatchId}, 1, ${soldLine}, ${g.pump.id}, 1, 1, ${d.each},
                    ${executiveId})`;
        }

        // The farmer who pays a part and cancels.
        const c = g.cancelled;
        const farmer = await customer(c.account[project], c.name, 'farm');
        const gone = c.order[project];
        const goneLine = await order(gone, c.soNo[project], farmer, 'confirmed', '56000.00', {
          item: g.pump.id,
          sku: g.pump.sku,
          name: g.pump.name,
          qty: 2,
        });
        await need(gone, goneLine, g.pump.id, 2, 2);
        await payment(gone, 1, {
          key: 'advance',
          label: 'Advance',
          amount: '56000.00',
          due_rule: 'on_confirmation',
          state: 'due',
          due_on: tx`(now() at time zone 'Asia/Kolkata')::date`,
        });

        // The kit of which one part is here.
        const k = g.kitOrder;
        const kitFarmer = await customer(k.account[project], k.name, 'farm');
        const kitOrder = k.order[project];
        const kitLine = await order(kitOrder, k.soNo[project], kitFarmer, 'confirmed', '40000.00', {
          kit: g.kit.id,
          sku: g.kit.sku,
          name: g.kit.name,
          qty: 1,
        });
        await need(kitOrder, kitLine, g.pump.id, 1, 1);
        await need(kitOrder, kitLine, g.panel.id, 1, 0);
        await tx`insert into reservations (id, entity_id, sales_order_id, sales_order_line_id, item_id,
                   warehouse_id, bin_id, qty, state, expires_at, created_by)
          values (${newId()}, ${COMPANY}, ${kitOrder}, ${kitLine}, ${g.panel.id}, ${hub.id}, ${hub.bin}, 1,
                  'active', now() + interval '15 days', ${executiveId})`;
        await tx`update stock_balances set qty_reserved = qty_reserved + 1
                  where entity_id = ${COMPANY} and bin_id = ${hub.bin} and item_id = ${g.panel.id}`;
        await payment(kitOrder, 1, {
          key: 'advance',
          label: 'Advance',
          amount: '20000.00',
          paid_amount: '20000.00',
          due_rule: 'on_confirmation',
          state: 'paid',
        });
        await payment(kitOrder, 2, {
          key: 'balance',
          label: 'Balance',
          amount: '20000.00',
          due_rule: 'before_dispatch',
          state: 'pending',
        });

        await fromTally(tx, i, d.soNo[project], d.name, [
          ['sales', 'Sales', d.invoices[0][project], d.each],
          ['sales', 'Sales', d.invoices[1][project], d.each],
          ['credit_note', 'Credit Note', d.creditNote[project], d.each],
          ['receipt', 'Receipt', d.receipt[project], d.each],
        ]);
        await fromTally(tx, i, c.soNo[project], c.name, [
          ['receipt', 'Receipt', c.receipt[project], c.paid],
        ]);
      });
    }
  });
}

/** Records read from Tally that wait under To match, each naming its order, for Accounts to match. */
async function fromTally(
  tx: Tx,
  place: number,
  soNo: string,
  party: string,
  records: readonly (readonly [type: string, typeName: string, no: string, amount: string])[],
): Promise<void> {
  for (const [n, [type, typeName, no, amount]] of records.entries()) {
    await tx`insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id, type,
               type_name, voucher_no, voucher_date, party_name, buyer_order_no, amount, is_cancelled, is_optional,
               payload_json, state, state_changed_at, received_at, updated_at)
      values (${newId()}, ${COMPANY}, ${TALLY_COMPANY}, ${CONNECTOR_ID},
              ${`journey-goods-${soNo.replaceAll('/', '-')}-${String(n)}`}, ${place * 10 + n + 1}, ${type},
              ${typeName}, ${no}, '2026-11-20', ${party}, ${soNo}, ${amount}, false, false, '{}'::jsonb,
              'unlinked', now(), now(), now())`;
  }
}
