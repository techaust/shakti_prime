import { newId, SYSTEM_WORKERS_PRINCIPAL_ID, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  cancelDispatch,
  createDispatch,
  deliverDispatch,
  departDispatch,
  pickDispatch,
  readyDispatch,
  recordEwayBill,
} from '../../src/commands/inventory/dispatch';
import { fillBackorders } from '../../src/commands/inventory/reservations-jobs';
import { createReturn, disposeReturn, receiveReturn } from '../../src/commands/inventory/returns';
import { confirmSalesOrder } from '../../src/commands/sales/confirm-order';
import { readDispatchHolds } from '../../src/queries/inventory/dispatch-holds';
import { loadChallanForPrint } from '../../src/queries/inventory/dispatch-print';
import { readDispatchSheet } from '../../src/queries/inventory/dispatch';
import { returnSeen } from '../fixtures/seen';
import { heldCommand, meets } from '../held-command';
import { reservationFixture, type ReservationFixture } from '../stock/reservation-fixture';
import { gain, notPicked, photo, run, type ReturnsWorld } from '../stock/returns-fixture';
import { stockFixture } from '../stock/stock-fixture';

afterAll(closeDb);

/**
 * What a dispatch is worth (docs/runs/phase7/fu-goods-and-money.md, table 5): a kit sent in parts
 * goes at its parts' own prices on the list it was sold from, as they were when the order was made;
 * in every order of sending the values add up to the line; a kit with a part without a price asks
 * for the e-way bill by the whole kit. The arithmetic itself is `consignment.test.ts`'s.
 */

const E = 2;
const TOTAL = '151200.00';
let w: ReturnsWorld;
let f: ReservationFixture;
let list: string;
let kit: string;

/** The rooftop's parts: how many one kit takes, the list's price, and what the plan says they are worth. */
interface Part {
  id: string;
  qty: string;
  price: string;
  worth: string;
  needsBill: boolean;
}
let frame: Part;
let panels: Part;
let inverter: Part;
const parts = () => [frame, panels, inverter];

let seq = 0;

/** A confirmed and paid order of one line, sold from the list. */
async function soldOrder(line: {
  kitId?: string;
  itemId?: string;
  qty?: string;
  total?: string;
}): Promise<string> {
  const orderId = newId();
  seq += 1;
  const total = line.total ?? TOTAL;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id, tier_id,
                 price_list_id, place_of_supply_state, supply_kind, subtotal, cgst, sgst, igst, tax_total,
                 round_off, grand_total, created_by)
        values (${orderId}, ${E}, ${`V${f.tag}/${String(seq)}`}, '2098-99', ${f.account}, 'farm', ${f.site},
                ${f.tierId}, ${list}, '08', 'intra', ${total}, 0, 0, 0, 0, 0, ${total}, ${w.lc.id})`;
      await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, kit_id, sku,
                 description, unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value, cgst,
                 sgst, igst, line_total)
        values (${newId()}, ${E}, ${orderId}, 1, ${line.itemId ?? null}, ${line.kitId ?? null},
                ${`VL-${f.tag}`}, 'Rooftop kit 3 kW', 'set', ${line.qty ?? '1'}, 0, '8541', ${f.taxRate},
                12.00, ${total}, 0, 0, 0, ${total})`;
    }),
  );
  await run(w.lc, confirmSalesOrder, { entityId: E, orderId });
  await asMigrator(
    (m) => m`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                                             paid_amount, due_rule, state, created_by)
      values (${newId()}, ${E}, ${orderId}, 1, 'advance', 'Advance', ${total}, ${total},
              'on_confirmation', 'paid', ${w.lc.id})`,
  );
  return orderId;
}

/** Stock for `kits` rooftops. */
async function stockFor(kits: number): Promise<void> {
  for (const p of parts()) {
    await gain(w, w.s.binA, p.id, String(Number(p.qty) * kits), '100');
  }
}

/** Makes a dispatch of the order and picks what is given of each item. */
async function picked(
  orderId: string,
  goods: Readonly<Record<string, string>>,
  hubId = w.s.hub,
): Promise<string> {
  const { dispatchId } = await run<{ dispatchId: string }>(w.manager, createDispatch, {
    entityId: E,
    kind: 'delivery',
    salesOrderId: orderId,
    hubId,
  });
  const lines = await asMigrator(
    (m) => m<{ id: string; itemId: string }[]>`
      select id, item_id as "itemId" from dispatch_lines where dispatch_id = ${dispatchId}`,
  );
  for (const [itemId, qty] of Object.entries(goods)) {
    const line = lines.find((l) => l.itemId === itemId);
    if (line === undefined) throw new Error(`nothing of ${itemId} on the dispatch`);
    await run(w.manager, pickDispatch, {
      entityId: E,
      dispatchId,
      lineId: line.id,
      qty: Number(qty).toFixed(3),
    });
  }
  return dispatchId;
}

const workers = (): Principal => ({
  ...principalFor('system:workers', [E]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});

const ready = async (dispatchId: string) =>
  run(w.manager, readyDispatch, {
    entityId: E,
    dispatchId,
    without: await notPicked(dispatchId),
  });

const sheet = (who: Principal, dispatchId: string) =>
  asPrincipal(who, (ctx) => readDispatchSheet(ctx, { entityId: E, dispatchId }));

/** The ready dispatch goes out, with its e-way bill where one is asked for. */
async function leaves(dispatchId: string): Promise<void> {
  const { needsEwayBill } = await sheet(w.manager, dispatchId);
  if (needsEwayBill === true) {
    await run(w.manager, recordEwayBill, {
      entityId: E,
      dispatchId,
      ewbNo: String(100_000_000_000 + Math.floor(Math.random() * 899_999_999_999)),
      validFrom: new Date(Date.now() - 3_600_000).toISOString(),
      validUntil: new Date(Date.now() + 86_400_000).toISOString(),
      vehicleNo: 'RJ14AB1234',
      linkedRefType: 'challan',
      linkedRef: 'DC-TEST/0001',
    });
  }
  await run(w.manager, departDispatch, { entityId: E, dispatchId });
}

async function arrives(dispatchId: string): Promise<void> {
  await run(w.manager, deliverDispatch, {
    entityId: E,
    dispatchId,
    arrivalPhotoFileId: await photo(w.manager, E),
  });
}

/** Picks, readies and sends the goods; answers what the dispatch was worth and whether it asked for a bill. */
async function sent(
  orderId: string,
  goods: Readonly<Record<string, string>>,
): Promise<{ dispatchId: string; value: string | null; asked: boolean | null }> {
  const dispatchId = await picked(orderId, goods);
  await ready(dispatchId);
  const { consignmentValue, needsEwayBill } = await sheet(w.manager, dispatchId);
  await leaves(dispatchId);
  return { dispatchId, value: consignmentValue, asked: needsEwayBill };
}

const paise = (value: string | null) => Math.round(Number(value) * 100);
const added = (values: readonly (string | null)[]) => values.reduce((s, v) => s + paise(v), 0);

/** Changes a price on the list as the Price Master does, which the log records. */
async function reprice(itemId: string, price: string): Promise<void> {
  await asMigrator(
    (m) => m`insert into price_list_items (id, price_list_id, item_id, price, created_by)
      values (${newId()}, ${list}, ${itemId}, ${price}, ${w.exec.id})
      on conflict (price_list_id, item_id) do update set price = excluded.price`,
  );
}

let itemSeq = 0;
async function newItem(name: string, tag: string): Promise<string> {
  const id = newId();
  itemSeq += 1;
  await asMigrator(
    (
      m,
    ) => m`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, is_active, is_stocked)
      values (${id}, ${`VX-${tag}-${String(itemSeq)}`}, ${`${name} ${tag} ${String(itemSeq)}`}, 'other', '8541',
              'nos', false, true, true)`,
  );
  return id;
}

/** A kit of these parts, with its own price on the list. */
async function newKit(of: readonly { id: string; qty: string }[], sku: string): Promise<string> {
  const id = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into kits (id, sku, name) values (${id}, ${sku}, ${`Value kit ${sku}`})`;
      for (const p of of) {
        await tx`insert into kit_components (id, kit_id, item_id, qty) values (${newId()}, ${id}, ${p.id}, ${p.qty})`;
      }
      await tx`insert into price_list_items (id, price_list_id, kit_id, price, created_by)
        values (${newId()}, ${list}, ${id}, 135000, ${w.exec.id})`;
    }),
  );
  return id;
}

beforeAll(async () => {
  const exec = await createTestPrincipal('executive');
  const manager = await createTestPrincipal('inventory_manager', [E]);
  const checker = await createTestPrincipal('inventory_manager', [E]);
  const lc = await createTestPrincipal('tele_caller_lc', [E]);
  const s = await stockFixture(exec.id);
  f = await reservationFixture(E, lc.id, '302044');
  const quarantine = newId();
  const surplus = newId();
  list = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into bins (id, warehouse_id, code, kind, created_by) values
        (${quarantine}, ${s.hub}, 'Q1', 'quarantine', ${exec.id}),
        (${newId()}, ${s.otherHub}, 'DISPATCH', 'dispatch', ${exec.id})`;
      const tier = newId();
      await tx`insert into price_tiers (id, code, name) values (${tier}, ${`v_${f.tag.toLowerCase()}`}, ${`Value tier ${f.tag}`})`;
      await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, created_by)
        values (${list}, ${tier}, ${E}, 1, '2026-04-01', ${exec.id})`;
    }),
  );
  w = { E, s, f, quarantine, surplus, manager, lc, exec, checker, vendor: '' };
  const part = async (name: string, rest: Omit<Part, 'id'>): Promise<Part> => {
    const id = await newItem(name, f.tag);
    await reprice(id, rest.price);
    return { id, ...rest };
  };
  frame = await part('Frame', { qty: '1', price: '18000.00', worth: '19302.13', needsBill: false });
  panels = await part('Panel', { qty: '6', price: '13500.00', worth: '86859.57', needsBill: true });
  inverter = await part('Inverter', {
    qty: '1',
    price: '42000.00',
    worth: '45038.30',
    needsBill: false,
  });
  kit = await newKit(parts(), `VK-${f.tag}`);
});

afterAll(async () => {
  await asMigrator(async (m) => {
    await m`update items set archived_at = now() where archived_at is null
              and (sku like ${`VX-${f.tag}-%`} or sku in (${`RP-${f.tag}`}, ${`RI-${f.tag}`}))`;
    await m`update kits set archived_at = now() where archived_at is null and sku like ${`VK-${f.tag}%`}`;
  });
});

describe('a kit sent in three parts', () => {
  it('goes at each part’s own price in every order of sending, and adds up to the line', async () => {
    const [a, b, c] = [0, 1, 2];
    for (const order of [
      [a, b, c],
      [a, c, b],
      [b, a, c],
      [b, c, a],
      [c, a, b],
      [c, b, a],
    ]) {
      await stockFor(1);
      const orderId = await soldOrder({ kitId: kit });
      const values: (string | null)[] = [];
      for (const i of order) {
        const p = parts()[i];
        if (p === undefined) throw new Error('no part');
        const { value, asked } = await sent(orderId, { [p.id]: p.qty });
        expect({ value, asked }).toEqual({ value: p.worth, asked: p.needsBill });
        values.push(value);
      }
      expect(added(values)).toBe(paise(TOTAL));
    }
  });

  it('is worth the line when it goes whole, each part at its own value on the sheet and the challan', async () => {
    await stockFor(1);
    const orderId = await soldOrder({ kitId: kit });
    const { dispatchId, value, asked } = await sent(
      orderId,
      Object.fromEntries(parts().map((p) => [p.id, p.qty])),
    );
    expect({ value, asked }).toEqual({ value: TOTAL, asked: true });
    const seen = await sheet({ ...w.exec, entityIds: [E] }, dispatchId);
    expect(seen.valuedByKit).toBe(false);
    expect(Object.fromEntries(seen.lines.map((l) => [l.itemId, l.value]))).toEqual(
      Object.fromEntries(parts().map((p) => [p.id, p.worth])),
    );
    const printed = await challanOf(dispatchId);
    expect(printed.lines).toHaveLength(1);
    expect(printed.lines[0]).toMatchObject({ qty: '1', value: TOTAL, partOfValue: null });
    expect(printed.lines[0]?.components.map((c) => c.value).sort()).toEqual(
      parts()
        .map((p) => p.worth)
        .sort(),
    );
  });

  it('takes the prices of the day the order was made, whatever the list says since', async () => {
    await stockFor(2);
    const before = await soldOrder({ kitId: kit });
    await reprice(frame.id, '90000.00');
    await reprice(panels.id, '1.00');
    try {
      expect((await sent(before, { [frame.id]: '1' })).value).toBe(frame.worth);
      const after = await soldOrder({ kitId: kit });
      expect((await sent(after, { [frame.id]: '1' })).value).toBe('103086.23');
    } finally {
      await reprice(frame.id, frame.price);
      await reprice(panels.id, panels.price);
    }
  });

  it('adds up to the line when a dispatch between is cancelled and a panel comes back', async () => {
    await stockFor(1);
    const orderId = await soldOrder({ kitId: kit });
    const first = await sent(orderId, { [panels.id]: '3' });
    expect(first.value).toBe('43429.79');
    const dropped = await picked(orderId, { [panels.id]: '1' });
    await ready(dropped);
    expect((await sheet(w.manager, dropped)).consignmentValue).toBe('14476.59');
    await run(w.manager, cancelDispatch, {
      entityId: E,
      dispatchId: dropped,
      reason: 'The lorry did not come',
    });
    const second = await sent(orderId, { [panels.id]: '2', [frame.id]: '1' });
    expect(second.value).toBe(((2_895_319 + 1_930_213) / 100).toFixed(2));
    // One panel of the first three comes back, and is held for the same order again.
    await arrives(first.dispatchId);
    const [line] = await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from dispatch_lines where dispatch_id = ${first.dispatchId} and item_id = ${panels.id}`,
    );
    const back = await run<{ returnId: string }>(w.manager, createReturn, {
      entityId: E,
      kind: 'customer',
      dispatchId: first.dispatchId,
      reason: 'One panel was the wrong one',
      lines: [{ sourceLineId: line?.id, qty: '1' }],
    });
    await run(w.manager, receiveReturn, await returnSeen(w.manager, E, back.returnId));
    const [returned] = await asMigrator(
      (m) =>
        m<{ id: string }[]>`select id from stock_return_lines where return_id = ${back.returnId}`,
    );
    await run(w.manager, disposeReturn, {
      entityId: E,
      returnId: back.returnId,
      lineId: returned?.id,
      decision: 'storage',
      qty: '1',
      binId: w.s.binA,
    });
    // Back on its shelf, the panel is held for the order that waits for it, as the platform does.
    await run(workers(), fillBackorders, { entityId: E, itemId: panels.id });
    const last = await sent(orderId, { [panels.id]: '2', [inverter.id]: '1' });
    // The panel that came back takes off what it went out at: a third of the first three.
    expect(added([first.value, second.value, last.value]) - paise('14476.60')).toBe(paise(TOTAL));
  });
});

/** The dispatch's challan, as the render worker reads it. */
async function challanOf(dispatchId: string) {
  const [row] = await asMigrator(
    (m) => m<{ id: string }[]>`select id from delivery_challans where dispatch_id = ${dispatchId}`,
  );
  return asPrincipal(workers(), (ctx) => loadChallanForPrint(ctx, row?.id ?? ''));
}

describe('several of one line, from two hubs', () => {
  it('add up to the line when two dispatches are made ready at once, whichever is first', async () => {
    for (const firstHub of [0, 1]) {
      const item = await newItem('Pump', f.tag);
      await gain(w, w.s.binA, item, '1', '100');
      await gain(w, w.s.otherBin, item, '1', '100');
      const orderId = await soldOrder({ itemId: item, qty: '2', total: '100.01' });
      const dispatches = [
        await picked(orderId, { [item]: '1' }, w.s.hub),
        await picked(orderId, { [item]: '1' }, w.s.otherHub),
      ];
      const [one = '', two = ''] = firstHub === 0 ? dispatches : [...dispatches].reverse();
      const met = await meets(
        await heldCommand(w.manager, readyDispatch, { entityId: E, dispatchId: one }),
        () => ready(two),
      );
      expect(met).toMatchObject({ waited: true, refused: undefined });
      // Without the order's lock both would be worth ₹50.01.
      expect((await sheet(w.manager, one)).consignmentValue).toBe('50.01');
      expect((await sheet(w.manager, two)).consignmentValue).toBe('50.00');
    }
  });
});

describe('a kit with a part without a price', () => {
  it('asks for the e-way bill by the whole kit for any of its parts, by the command and the definer', async () => {
    const plain = await newItem('Cable without a price', f.tag);
    const bare = await newKit([frame, { id: plain, qty: '10' }], `VK-${f.tag}-B`);
    await gain(w, w.s.binA, frame.id, '1', '100');
    await gain(w, w.s.binA, plain, '10', '100');
    const orderId = await soldOrder({ kitId: bare });
    // A price set since does not count: the order was made without one.
    await reprice(plain, '10.00');
    const dispatchId = await picked(orderId, { [frame.id]: '1' });
    await ready(dispatchId);
    const seen = await sheet({ ...w.exec, entityIds: [E] }, dispatchId);
    expect(seen).toMatchObject({ consignmentValue: TOTAL, valuedByKit: true, needsEwayBill: true });
    expect(seen.lines.find((l) => l.itemId === frame.id)).toMatchObject({
      value: null,
      kitValue: TOTAL,
    });
    // Whoever reads no order's amounts is told that a whole kit is counted, never a line's worth.
    const store = await sheet(w.manager, dispatchId);
    expect(store.valuedByKit).toBe(true);
    expect(store.lines.every((l) => l.value === null && l.kitValue === null)).toBe(true);
    // It cannot leave without the bill, by the page's holds, the command or the definer.
    expect(
      (await asPrincipal(w.manager, (ctx) => readDispatchHolds(ctx, { entityId: E, dispatchId })))
        .holds,
    ).toEqual(['eway_bill_required']);
    await expect(run(w.manager, departDispatch, { entityId: E, dispatchId })).rejects.toMatchObject(
      { details: { reason: 'eway_bill_required' } },
    );
    await expect(
      asPrincipal(w.manager, ({ tx }) =>
        tx.execute(sql`select app.dispatch_depart(${dispatchId}::uuid, null, null, null)`),
      ),
    ).rejects.toMatchObject({ cause: { constraint_name: 'eway_bill_required' } });
    const printed = await challanOf(dispatchId);
    expect(printed.lines[0]).toMatchObject({
      kit: true,
      qty: '0',
      value: null,
      partOfValue: TOTAL,
    });
    expect(printed.lines[0]?.components).toMatchObject([{ qty: '1.000', value: null }]);
    await leaves(dispatchId);
    // The rest of it asks again: each dispatch is judged by itself.
    expect(await sent(orderId, { [plain]: '10' })).toMatchObject({ value: TOTAL, asked: true });
  });

  it('is worth its line when it goes whole, and is printed so', async () => {
    const plain = await newItem('Cable without a price', f.tag);
    const bare = await newKit([frame, { id: plain, qty: '10' }], `VK-${f.tag}-C`);
    await gain(w, w.s.binA, frame.id, '2', '100');
    await gain(w, w.s.binA, plain, '20', '100');
    const orderId = await soldOrder({ kitId: bare, qty: '2', total: '90000.00' });
    // One whole kit of the two, then the other: each is worth a kit.
    for (let sentKits = 0; sentKits < 2; sentKits += 1) {
      const { dispatchId, value, asked } = await sent(orderId, { [frame.id]: '1', [plain]: '10' });
      expect({ value, asked }).toEqual({ value: '45000.00', asked: false });
      expect((await challanOf(dispatchId)).lines[0]).toMatchObject({
        qty: '1',
        value: '45000.00',
        partOfValue: null,
      });
    }
  });
});

describe('app.dispatch_ready()', () => {
  it('takes no values that are not those of what is picked', async () => {
    await stockFor(1);
    const orderId = await soldOrder({ kitId: kit });
    const dispatchId = await picked(orderId, { [frame.id]: '1' });
    const [line] = await asMigrator(
      (m) =>
        m<{ id: string }[]>`select id from sales_order_lines where sales_order_id = ${orderId}`,
    );
    const share = { lineId: line?.id, itemId: frame.id, value: '10.00', kitValue: null };
    const refused = 'the shares are not those of what is picked';
    for (const [shares, why] of [
      [[], refused],
      [[{ ...share, itemId: panels.id }], refused],
      // A line has one value or the other, by the table's own check.
      [[{ ...share, kitValue: '10.00' }], 'dispatch_lines_kit_value_check'],
      [[{ ...share, value: '151200.01' }], refused],
      [[{ ...share, value: null, kitValue: '151200.01' }], refused],
    ] as const) {
      await expect(
        asPrincipal(w.manager, async ({ tx }) => {
          const [no] = (await tx.execute(
            sql`select fy, next_no from document_sequences
                 where entity_id = ${E} and doc_type = 'challan' order by fy desc limit 1`,
          )) as unknown as { fy: string; next_no: number }[];
          await tx.execute(
            sql`select app.dispatch_ready(${dispatchId}::uuid, ${no?.fy ?? ''}, ${(no?.next_no ?? 1) - 1}::integer,
                       'V/DC/0001', '[]'::jsonb, null, null, null, ${JSON.stringify(shares)}::text::jsonb)`,
          );
        }),
      ).rejects.toMatchObject({
        cause: { message: expect.stringContaining(why) as unknown },
      });
    }
    await ready(dispatchId);
    expect((await sheet(w.manager, dispatchId)).consignmentValue).toBe(frame.worth);
  });
});
