// U2 purchase orders and goods receipt (docs/03-roadmap-appendix/phase3.md §7.2): the order,
// receipt and reorder commands on real Postgres. Hubs, bins, items, vendors and GST rates are this
// file's own (tagged), since the suites never clean the shared tables. Values are test data.
import {
  AsReadChange,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  principalFor,
  withoutIds,
} from '@shakti/db/testing';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit, memoryAuditSink } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand, executeQuery } from '../../src/command/execute';
import { runCommand } from '../../src/command/run-command';
import { reverseStock } from '../../src/commands/inventory/stock';
import {
  approvePurchaseOrder,
  cancelPurchaseOrder,
  closePurchaseOrder,
  createPurchaseOrder,
  requestPurchaseOrderPdf,
  sendPurchaseOrder,
  updatePurchaseOrder,
} from '../../src/commands/procurement/orders';
import { postGoodsReceipt, reverseGoodsReceipt } from '../../src/commands/procurement/receipts';
import {
  draftReorders,
  removeReorderRule,
  setReorderRule,
} from '../../src/commands/procurement/reorder';
import { databaseOutboxSink as outbox, memoryOutboxSink } from '../../src/outbox/sink';
import {
  getPurchaseOrder,
  getPurchaseOrderPdf,
  getReceiveGoods,
  purchaseOrderForPrint,
  purchaseOrderMailTo,
  listGoodsReceipts,
  listPurchaseOrders,
  purchaseOrderOverdue,
} from '../../src/queries/procurement/order-queries';
import { notifyEvent } from '../../src/commands/notifications/notify';
import { purchaseOrderPdfFileId } from '../../src/procurement/po-pdf';
import { stockMove, type StockMovementLine } from '../../src/stock/move';
import { readBefore, toldOf } from '../as-read-press';
import { heldCommand, meets } from '../held-command';
import { orderSeen, receivedSeen } from '../fixtures/seen';
import {
  averageOf,
  costOf,
  onHand,
  serialOf,
  stockFixture,
  type StockFixture,
} from '../stock/stock-fixture';
import { expectHeldToPage } from '../held-to-page';
import { schema } from '@shakti/db';
import { asShownNow } from '../shown-now';

let f: StockFixture;
let manager: Principal; // Inventory Manager of every company: drafts
let checker: Principal; // a second Inventory Manager: approves another's drafts
let managerOne: Principal; // Inventory Manager of company 1 only
let executive: Principal;
let vendor: string;
let otherVendor: string;
let contact: string;
let meter: string; // an item bought in coils of 100 metres
let patterned: string; // a tracked item whose serials match PMP-0000
const made: string[] = []; // items a test makes for itself

const QUOTE_DAY = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

beforeAll(async () => {
  manager = await createTestPrincipal('inventory_manager');
  checker = await createTestPrincipal('inventory_manager');
  managerOne = await createTestPrincipal('inventory_manager', [1]);
  executive = await createTestPrincipal('executive');
  f = await stockFixture(manager.id);
  vendor = newId();
  otherVendor = newId();
  contact = newId();
  meter = newId();
  patterned = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into vendors (id, name, state_code, created_by) values
        (${vendor}, ${`PO vendor ${f.tag}`}, '08', ${manager.id}),
        (${otherVendor}, ${`PO vendor two ${f.tag}`}, '27', ${manager.id})`;
      await tx`insert into vendor_contacts (id, vendor_id, name, email, position, created_by)
        values (${contact}, ${vendor}, 'Sales desk', 'sales@example.com', 1, ${manager.id})`;
      await tx`insert into items (id, sku, name, category, hsn, unit, purchase_unit, purchase_unit_factor,
                                  is_serial_tracked, serial_pattern, is_active)
        values (${meter}, ${`PM-${f.tag}`}, ${`PO cable coil ${f.tag}`}, 'cable', '8544', 'metre', 'nos', 100, false, null, true),
               (${patterned}, ${`PP-${f.tag}`}, ${`PO pump ${f.tag}`}, 'pump', '8413', 'nos', null, null, true, 'PMP-[0-9]{4}', true)`;
      // Item rates, so this file's GST never meets another suite's HSN rows.
      await tx`insert into tax_rates (id, item_id, rate_pct, effective_from) values
        (${newId()}, ${f.cable}, 18, '2020-01-01'), (${newId()}, ${f.pump}, 18, '2020-01-01'),
        (${newId()}, ${meter}, 18, '2020-01-01'), (${newId()}, ${patterned}, 12, '2020-01-01')`;
      await tx`insert into item_vendors (id, item_id, vendor_id, is_preferred, created_by) values
        (${newId()}, ${f.cable}, ${vendor}, true, ${manager.id}),
        (${newId()}, ${meter}, ${vendor}, true, ${manager.id}),
        (${newId()}, ${f.pump}, ${otherVendor}, true, ${manager.id})`;
      await tx`insert into vendor_quotes (id, purchase_unit, unit_factor, vendor_id, item_id, entity_id, rate, valid_from, valid_until, recorded_by)
        values (${newId()}, 'metre', 1, ${vendor}, ${f.cable}, null, 52.5, '2020-01-01', '2099-12-31', ${manager.id}),
               (${newId()}, 'metre', 1, ${vendor}, ${f.cable}, 1, 48.25, '2020-01-01', '2099-12-31', ${manager.id}),
               (${newId()}, 'metre', 1, ${vendor}, ${f.cable}, 2, 40, '2020-01-01', ${QUOTE_DAY()}, ${manager.id})`;
    }),
  );
});
afterAll(async () => {
  await asMigrator(
    (m) => m`update items set archived_at = coalesce(archived_at, now()), is_active = false
               where id = any(${[f.cable, f.pump, meter, patterned, ...made]}::uuid[])`,
  );
  await closeDb();
});

function run<T = Record<string, unknown>>(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
): Promise<T> {
  return asPrincipal(principal, async (context): Promise<unknown> =>
    runCommand(command, { context, audit, outbox }, await asShownNow(command, input)),
  ) as Promise<T>;
}

interface Ref {
  id: string;
  entityId: number;
  poNo: string;
  state: string;
}
interface ReceiptRef {
  id: string;
  grnNo: string;
  state: string;
  purchaseOrderState: string;
  movementCount: number;
}

const draft = (extra: Record<string, unknown> = {}) => ({
  entityId: 1,
  vendorId: vendor,
  deliverToWarehouseId: f.hub,
  lines: [{ itemId: f.cable, qty: '10', rate: '100' }],
  ...extra,
});

/** A sent order of `lines`, drafted by the manager and approved by the checker. */
async function sentOrder(lines: unknown[], entityId = 1): Promise<Ref> {
  const po = await run<Ref>(manager, createPurchaseOrder, draft({ entityId, lines }));
  await run(checker, approvePurchaseOrder, await orderSeen(checker, po.id));
  return run<Ref>(manager, sendPurchaseOrder, { purchaseOrderId: po.id, via: 'by_hand' });
}

async function lineIds(poId: string): Promise<Record<string, string>> {
  const rows = await asMigrator(
    (m) =>
      m<{ id: string; item_id: string }[]>`select id, item_id from po_lines where po_id = ${poId}`,
  );
  return Object.fromEntries(rows.map((r) => [r.item_id, r.id]));
}

async function rateRows(
  poId: string,
): Promise<{ unit_rate: string; amount: string; quote_id: string | null }[]> {
  return asMigrator(
    (m) => m<{ unit_rate: string; amount: string; quote_id: string | null }[]>`
      select r.unit_rate::text, r.amount::text, r.quote_id from po_line_rates r
        join po_lines l on l.id = r.po_line_id where l.po_id = ${poId} order by l.line_no`,
  );
}

const NO_PO_WRITE = [
  'general_manager',
  'store_manager',
  'accounts',
  'tele_caller_lc',
  'project_manager',
  'agent:sizing',
  'agent:chief',
] as const;

describe('procurement.po.create / update', () => {
  it('drafts an order numbered from the series, with the amount and no rate in the audit or event', async () => {
    const recorded = memoryAuditSink();
    const emitted = memoryOutboxSink();
    const po = (await asPrincipal(manager, (context) =>
      runCommand(
        createPurchaseOrder,
        { context, audit: recorded, outbox: emitted },
        { ...draft(), seen: { packs: [{ itemId: f.cable, unit: 'metre', factor: '1.000' }] } },
      ),
    )) as Ref;
    expect(po).toMatchObject({ entityId: 1, state: 'draft' });
    expect(po.poNo).toMatch(/\/PO\/\d{4}-\d{2}\/\d{4}$/);
    expect(await rateRows(po.id)).toEqual([
      { unit_rate: '100.0000', amount: '1000.00', quote_id: null },
    ]);
    const [line] = await asMigrator(
      (m) => m<{ purchase_unit: string; unit_factor: string; tax_rate_pct: string }[]>`
        select purchase_unit, unit_factor::text, tax_rate_pct::text from po_lines where po_id = ${po.id}`,
    );
    expect(line).toEqual({ purchase_unit: 'metre', unit_factor: '1.000', tax_rate_pct: '18.00' });
    expect(recorded.records[0]).toMatchObject({
      command: 'procurement.po.create',
      after: { poNo: po.poNo, state: 'draft', lineCount: 1 },
    });
    expect(emitted.records[0]).toMatchObject({
      type: 'procurement.po.drafted',
      payload: { source: 'manual', vendorId: vendor, lineCount: 1 },
    });
    const told = withoutIds([recorded.records, emitted.records]);
    expect(told).not.toMatch(/1000|"rate"|amount/);
  });

  /** A quote of the vendor for this file's cable, as the vendor's page records one. */
  async function quoteOf(rate: string, entityId: number | null, of = vendor): Promise<string> {
    const id = newId();
    await asMigrator(
      (m) => m`
        insert into vendor_quotes (id, purchase_unit, unit_factor, vendor_id, item_id, entity_id, rate, valid_from, valid_until, recorded_by)
        values (${id}, 'metre', 1, ${of}, ${f.cable}, ${entityId}, ${rate}, '2020-01-01', '2099-12-31', ${manager.id})`,
    );
    return id;
  }
  const withdraw = (id: string) =>
    asMigrator(
      (m) => m`
      update vendor_quotes set withdrawn_at = now(), withdrawn_by = ${manager.id} where id = ${id}`,
    );
  const quoted = (quoteId: string, more: Record<string, unknown> = {}) =>
    draft({ lines: [{ itemId: f.cable, qty: '4', quoteId, ...more }] });

  it('takes the rate of the quote it is given and keeps which one it was', async () => {
    const [own, group] = [await quoteOf('51.75', 1), await quoteOf('50.1', null)];
    for (const [id, rate, amount] of [
      [own, '51.7500', '207.00'],
      [group, '50.1000', '200.40'],
    ] as const) {
      const po = await run<Ref>(manager, createPurchaseOrder, quoted(id));
      expect(await rateRows(po.id)).toEqual([{ unit_rate: rate, amount, quote_id: id }]);
    }
  });

  it('refuses a quote that is withdrawn, over, of another company, vendor or item, and saves nothing', async () => {
    const gone = await quoteOf('99', 1);
    await withdraw(gone);
    const over = await quoteOf('99', 1);
    await asMigrator(
      (m) => m`update vendor_quotes set valid_until = '2020-02-01' where id = ${over}`,
    );
    const drafts = async () =>
      asMigrator(
        async (m) =>
          (
            await m<{ n: number }[]>`
              select count(*)::int as n from purchase_orders where drafted_by = ${manager.id}`
          )[0]?.n,
      );
    const before = await drafts();
    const wrong = [
      gone,
      over,
      await quoteOf('99', 2),
      await quoteOf('99', 1, otherVendor),
      newId(),
    ];
    for (const id of wrong) {
      await expect(run(manager, createPurchaseOrder, quoted(id))).rejects.toMatchObject({
        code: 'conflict',
        details: { reason: 'po_quote_missing', itemId: f.cable },
      });
    }
    await expect(
      run(
        manager,
        createPurchaseOrder,
        draft({ lines: [{ itemId: meter, qty: '1', quoteId: await quoteOf('99', 1) }] }),
      ),
    ).rejects.toMatchObject({ details: { reason: 'po_quote_missing' } });
    expect(await drafts()).toBe(before);
  });

  it('saves the rate a person typed, also when it was the quote’s and the quote has changed since', async () => {
    const read = await quoteOf('100', 1);
    await withdraw(read);
    await quoteOf('130', 1);
    // Whoever took the quote is told that it is gone, and is not given the new one.
    await expect(run(manager, createPurchaseOrder, quoted(read))).rejects.toMatchObject({
      details: { reason: 'po_quote_missing' },
    });
    const po = await run<Ref>(manager, createPurchaseOrder, draft());
    expect(await rateRows(po.id)).toEqual([
      { unit_rate: '100.0000', amount: '1000.00', quote_id: null },
    ]);
    // One line says one of the two.
    await expect(
      run(manager, createPurchaseOrder, quoted(await quoteOf('60', 1), { rate: '60' })),
    ).rejects.toMatchObject({ code: 'validation_failed' });
  });

  it('is refused without procurement.po.write, and in another company', async () => {
    for (const role of NO_PO_WRITE) {
      await expect(
        run(
          principalFor(role, [1]),
          createPurchaseOrder,
          draft({ lines: [{ itemId: f.cable, qty: '1' }] }),
        ),
      ).rejects.toMatchObject({ code: 'forbidden' });
    }
    await expect(
      run(managerOne, createPurchaseOrder, draft({ entityId: 2 })),
    ).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('refuses a rate to a person without procurement.rate.read, and an unusable item, vendor or hub', async () => {
    const writerOnly = principalFor('inventory_manager', [1], {
      permissions: [{ key: 'procurement.po.write', scope: 'entity' }],
    });
    for (const asked of [draft(), quoted(newId())]) {
      await expect(run(writerOnly, createPurchaseOrder, asked)).rejects.toMatchObject({
        code: 'forbidden',
        details: { reason: 'procurement_rate_required' },
      });
    }
    await expect(
      run(manager, createPurchaseOrder, draft({ lines: [{ itemId: f.inactive, qty: '1' }] })),
    ).rejects.toMatchObject({ details: { reason: 'purchase_order_item_unusable' } });
    await expect(
      run(manager, createPurchaseOrder, draft({ deliverToWarehouseId: f.transitHub })),
    ).rejects.toMatchObject({ details: { reason: 'purchase_order_hub_unusable' } });
  });

  it('changes a draft, keeping a rate left out, and makes the editor its drafter', async () => {
    const po = await run<Ref>(manager, createPurchaseOrder, draft());
    await run(checker, updatePurchaseOrder, {
      purchaseOrderId: po.id,
      expectedAt: '2026-12-15',
      lines: [
        { itemId: f.cable, qty: '20' },
        { itemId: f.pump, qty: '2', rate: '1500' },
      ],
    });
    expect(await rateRows(po.id)).toEqual([
      { unit_rate: '100.0000', amount: '2000.00', quote_id: null },
      { unit_rate: '1500.0000', amount: '3000.00', quote_id: null },
    ]);
    const [row] = await asMigrator(
      (m) => m<{ drafted_by: string; expected_at: string }[]>`
        select drafted_by, expected_at::text from purchase_orders where id = ${po.id}`,
    );
    expect(row).toEqual({ drafted_by: checker.id, expected_at: '2026-12-15' });
  });

  it('refuses a change outside a draft, and a draft of another company', async () => {
    const po = await sentOrder([{ itemId: f.cable, qty: '1', rate: '10' }]);
    await expect(
      run(manager, updatePurchaseOrder, { purchaseOrderId: po.id, notes: 'Late' }),
    ).rejects.toMatchObject({ details: { reason: 'purchase_order_transition_not_allowed' } });
    const two = await run<Ref>(manager, createPurchaseOrder, draft({ entityId: 2 }));
    await expect(
      run(managerOne, updatePurchaseOrder, { purchaseOrderId: two.id, notes: 'x' }),
    ).rejects.toMatchObject({ code: 'not_found' });
    await expect(
      run(principalFor('general_manager', [1, 2]), updatePurchaseOrder, {
        purchaseOrderId: two.id,
        notes: 'x',
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('what the page of a purchase order showed (AGENTS.md §5)', () => {
  /** The facts the form opened with, as the caller's own page has them. */
  const formOf =
    (purchaseOrderId: string) => async (ctx: Parameters<typeof getPurchaseOrder>[0]) => {
      const order = await getPurchaseOrder(ctx, { purchaseOrderId });
      return {
        deliverToWarehouseId: order.deliverToWarehouseId,
        expectedAt: order.expectedAt,
        notes: order.notes,
        packs: order.lines.map((l) => ({ itemId: l.itemId, ...l.boughtIn })),
        lines: order.lines.map((l) => ({
          itemId: l.itemId,
          qty: l.qty,
          purchaseUnit: l.purchaseUnit,
          unitFactor: l.unitFactor,
          ...('unitRate' in l ? { unitRate: l.unitRate } : {}),
        })),
      };
    };
  const twoLines = () =>
    draft({
      lines: [
        { itemId: f.cable, qty: '10', rate: '100' },
        { itemId: meter, qty: '2', rate: '900' },
      ],
    });
  const trailOf = (who: Principal, command: string, purchaseOrderId: string) =>
    asMigrator(
      (m) => m<Record<'outcome' | 'input_json' | 'before_json' | 'after_json', unknown>[]>`
        select outcome, input_json, before_json, after_json from audit_logs
         where command = ${command} and actor_principal_id = ${who.id}
           and input_json ->> 'purchaseOrderId' = ${purchaseOrderId} order by id`,
    );

  it('a form is not saved over a colleague’s quantity and rate, and the trail says what changed', async () => {
    const po = await run<Ref>(manager, createPurchaseOrder, twoLines());
    const seen = await readBefore(manager, formOf(po.id), {
      by: checker,
      command: updatePurchaseOrder,
      input: {
        purchaseOrderId: po.id,
        lines: [
          { itemId: f.cable, qty: '60', rate: '88' },
          { itemId: meter, qty: '2', rate: '900' },
        ],
      },
    });
    expect(seen.lines[0]).toEqual({
      itemId: f.cable,
      qty: '10.000',
      purchaseUnit: 'metre',
      unitFactor: '1.000',
      unitRate: '100.0000',
    });
    const press = (shown: unknown) =>
      executeCommand(manager, {}, updatePurchaseOrder, {
        purchaseOrderId: po.id,
        notes: 'Deliver before noon',
        lines: [
          { itemId: f.cable, qty: '10', rate: '100' },
          { itemId: meter, qty: '2', rate: '900' },
        ],
        seen: shown as typeof seen,
      });

    const told = await toldOf(press(seen));
    expect(told).toMatchObject({
      changed: ['lines'],
      by: { kind: 'person', name: 'test inventory_manager' },
      now: { notes: null, lines: [{ qty: '60.000', unitRate: '88.0000' }, seen.lines[1]] },
    });
    expect((await rateRows(po.id)).map((r) => r.unit_rate)).toEqual(['88.0000', '900.0000']);

    // The order as it is now, read, may be written over; the trail says what that did.
    await press(told.now);
    expect((await rateRows(po.id)).map((r) => r.unit_rate)).toEqual(['100.0000', '900.0000']);
    const cable = { itemId: f.cable, sku: expect.any(String) as string };
    const trail = await trailOf(manager, 'procurement.po.update', po.id);
    expect(trail).toMatchObject([
      { outcome: 'failed', before_json: null, after_json: null },
      {
        outcome: 'ok',
        before_json: { poQuantities: [{ ...cable, qty: 60 }] },
        after_json: { poQuantities: [{ ...cable, qty: 10 }], poRatesChanged: [cable] },
      },
    ]);
    // The other line is not in it, and no rate, no note and none of the facts sent with the press.
    expect(JSON.stringify(trail)).not.toContain(meter + '","sku');
    expect(JSON.stringify(trail)).not.toMatch(/seen|unitRate|"88|"900|"100/);
  });

  it('a colleague’s change being saved is waited for, and then told', async () => {
    const po = await run<Ref>(manager, createPurchaseOrder, twoLines());
    const seen = await executeQuery(manager, {}, formOf(po.id));
    const met = await meets(
      await heldCommand(checker, updatePurchaseOrder, {
        purchaseOrderId: po.id,
        lines: [{ itemId: f.cable, qty: '60', rate: '88' }],
      }),
      () =>
        executeCommand(manager, {}, updatePurchaseOrder, {
          purchaseOrderId: po.id,
          notes: 'Deliver before noon',
          seen: seen as {
            lines: { itemId: string; qty: string; unitRate: string | null }[];
          } & typeof seen,
        }),
    );
    expect(met).toMatchObject({ waited: true, refused: 'changed_since_read' });
  });

  it('a line put in or taken out is in the trail with its quantity, an unchanged set is not', async () => {
    const po = await run<Ref>(manager, createPurchaseOrder, twoLines());
    const save = (lines: unknown[]) =>
      run(manager, updatePurchaseOrder, { purchaseOrderId: po.id, lines });
    await save([
      { itemId: meter, qty: '2.000' },
      { itemId: f.cable, qty: '10' },
    ]);
    await save([
      { itemId: f.cable, qty: '10' },
      { itemId: f.pump, qty: '3', rate: '1500' },
    ]);
    const [same, swapped] = await trailOf(manager, 'procurement.po.update', po.id);
    expect(same?.before_json).not.toHaveProperty('poQuantities');
    expect(same?.after_json).not.toHaveProperty('poQuantities');
    expect(same?.after_json).not.toHaveProperty('poRatesChanged');
    expect(swapped).toMatchObject({
      before_json: { poQuantities: [{ itemId: meter, qty: 2 }] },
      after_json: { poQuantities: [{ itemId: f.pump, qty: 3 }] },
    });
    expect(swapped?.after_json).not.toHaveProperty('poRatesChanged');
  });

  it('whoever does not read rates is told of the quantity alone, never of a rate', async () => {
    const po = await run<Ref>(manager, createPurchaseOrder, twoLines());
    const withoutRates = await createTestPrincipal('inventory_manager', [1], {
      permissions: manager.permissions.filter((g) => g.key !== 'procurement.rate.read'),
    });
    const change = (qty: string, rate: string) => ({
      by: checker,
      command: updatePurchaseOrder,
      input: {
        purchaseOrderId: po.id,
        lines: [
          { itemId: f.cable, qty, rate },
          { itemId: meter, qty: '2', rate: '900' },
        ],
      },
    });
    const press = (shown: unknown) =>
      executeCommand(withoutRates, {}, updatePurchaseOrder, {
        purchaseOrderId: po.id,
        notes: 'Deliver before noon',
        seen: shown as Awaited<ReturnType<ReturnType<typeof formOf>>>,
      });
    const seen = await readBefore(withoutRates, formOf(po.id), change('60', '88'));
    expect(JSON.stringify(seen)).not.toMatch(/rate/i);
    const told = await toldOf(press(seen));
    expect(told.now).toEqual({
      ...seen,
      lines: [{ ...seen.lines[0], qty: '60.000' }, seen.lines[1]],
    });

    // A rate alone is no news to somebody who may not read it: the press goes through.
    const again = await readBefore(withoutRates, formOf(po.id), change('60', '77'));
    expect(await press(again)).toMatchObject({ state: 'draft' });
    const trail = await trailOf(withoutRates, 'procurement.po.update', po.id);
    expect(trail.map((row) => row.outcome)).toEqual(['failed', 'ok']);
    expect(JSON.stringify(trail)).not.toMatch(/poRatesChanged|seen|"88|"77/);
  });

  it('a draft sent to the vendor meanwhile is not cancelled as a draft', async () => {
    const po = await run<Ref>(manager, createPurchaseOrder, draft());
    const { state } = await readBefore(
      manager,
      (ctx) => getPurchaseOrder(ctx, { purchaseOrderId: po.id }),
      { by: checker, command: approvePurchaseOrder, input: await orderSeen(checker, po.id) },
    );
    expect(state).toBe('draft');
    await run(checker, sendPurchaseOrder, { purchaseOrderId: po.id, via: 'by_hand' });
    const press = (shown: 'draft' | 'sent') =>
      executeCommand(manager, {}, cancelPurchaseOrder, {
        purchaseOrderId: po.id,
        reason: 'Drafted twice',
        seen: { state: shown },
      });
    const told = await toldOf(press('draft'));
    expect(told).toMatchObject({
      changed: ['state'],
      by: { kind: 'person', name: 'test inventory_manager' },
      now: { state: 'sent' },
    });
    const [row] = await asMigrator(
      (m) => m<{ state: string; cancel_reason: string | null }[]>`
        select state, cancel_reason from purchase_orders where id = ${po.id}`,
    );
    expect(row).toEqual({ state: 'sent', cancel_reason: null });
    expect(await press('sent')).toMatchObject({ state: 'cancelled' });
  });
});

describe('procurement.po.approve (question 5 (a))', () => {
  it('lets another Inventory Manager approve below ₹2,00,000 including GST', async () => {
    const po = await run<Ref>(
      manager,
      createPurchaseOrder,
      draft({ lines: [{ itemId: f.cable, qty: '1', rate: '100000' }] }),
    );
    await expect(
      run(checker, approvePurchaseOrder, await orderSeen(checker, po.id)),
    ).resolves.toMatchObject({
      state: 'approved',
    });
  });

  it('refuses the Inventory Manager at the limit, and lets an Executive approve it', async () => {
    // ₹1,69,491.53 with 18 % GST is ₹1,99,999.99, which rounds to ₹2,00,000: at the limit.
    const po = await run<Ref>(
      manager,
      createPurchaseOrder,
      draft({ lines: [{ itemId: f.cable, qty: '1', rate: '169491.53' }] }),
    );
    await expect(
      run(checker, approvePurchaseOrder, await orderSeen(checker, po.id)),
    ).rejects.toMatchObject({
      code: 'forbidden',
      details: { reason: 'po_approval_limit' },
    });
    await expect(
      run(executive, approvePurchaseOrder, await orderSeen(checker, po.id)),
    ).resolves.toMatchObject({
      state: 'approved',
    });
  });

  it('refuses an approver their own draft, unless they are an Executive', async () => {
    const po = await run<Ref>(manager, createPurchaseOrder, draft());
    await expect(
      run(manager, approvePurchaseOrder, await orderSeen(checker, po.id)),
    ).rejects.toMatchObject({
      code: 'forbidden',
      details: { reason: 'po_self_approval' },
    });
    const own = await run<Ref>(
      executive,
      createPurchaseOrder,
      draft({ lines: [{ itemId: f.cable, qty: '10', rate: '90000' }] }),
    );
    await expect(
      run(executive, approvePurchaseOrder, await orderSeen(checker, own.id)),
    ).resolves.toMatchObject({
      state: 'approved',
    });
  });

  it('refuses an order with a line without its rate', async () => {
    const po = await run<Ref>(
      manager,
      createPurchaseOrder,
      draft({ lines: [{ itemId: f.cable, qty: '1' }] }),
    );
    await expect(
      run(checker, approvePurchaseOrder, await orderSeen(checker, po.id)),
    ).rejects.toMatchObject({
      details: { reason: 'po_lines_incomplete' },
    });
  });

  it('refuses an order to a vendor who was archived, for an Executive too, until the vendor is back', async () => {
    const po = await run<Ref>(manager, createPurchaseOrder, draft());
    const reads = (who: Principal) =>
      asPrincipal(who, (ctx) => getPurchaseOrder(ctx, { purchaseOrderId: po.id }));
    expect(await reads(checker)).toMatchObject({ vendorArchived: false, approvalHolds: [] });
    const archived = (yes: boolean) =>
      asMigrator((m) => m`update vendors set is_active = ${!yes} where id = ${vendor}`);
    const seen = await orderSeen(checker, po.id);
    await archived(true);
    try {
      for (const who of [checker, executive]) {
        await expect(run(who, approvePurchaseOrder, seen)).rejects.toMatchObject({
          code: 'conflict',
          details: { reason: 'purchase_order_vendor_inactive' },
        });
        expect(await reads(who)).toMatchObject({
          vendorArchived: true,
          approvalHolds: ['purchase_order_vendor_inactive'],
        });
      }
      // Whoever reads no rate is told of the vendor and of no hold.
      const plain = await reads(principalFor('general_manager', [1]));
      expect(plain).toMatchObject({ state: 'draft', vendorArchived: true });
      expect(plain).not.toHaveProperty('approvalHolds');
      expect(await approvalOf(po.id)).toMatchObject({ state: 'draft', announced: 0 });
    } finally {
      await archived(false);
    }
    await expect(run(checker, approvePurchaseOrder, seen)).resolves.toMatchObject({
      state: 'approved',
    });
  });

  it('lets an order to an archived vendor be cancelled, and a sent one be received', async () => {
    const po = await run<Ref>(manager, createPurchaseOrder, draft());
    const sent = await sentOrder([{ itemId: f.cable, qty: '1', rate: '10' }]);
    const lines = await lineIds(sent.id);
    await asMigrator((m) => m`update vendors set is_active = false where id = ${vendor}`);
    try {
      await expect(
        run(manager, cancelPurchaseOrder, { purchaseOrderId: po.id, reason: 'Vendor gone' }),
      ).resolves.toMatchObject({ state: 'cancelled' });
      await expect(
        run(manager, postGoodsReceipt, {
          purchaseOrderId: sent.id,
          seen: await receivedSeen(sent.id),
          lines: [{ poLineId: lines[f.cable], qty: '1' }],
        }),
      ).resolves.toMatchObject({ purchaseOrderState: 'received' });
    } finally {
      await asMigrator((m) => m`update vendors set is_active = true where id = ${vendor}`);
    }
  });

  it('is refused without procurement.po.approve, and in another company', async () => {
    const po = await run<Ref>(manager, createPurchaseOrder, draft());
    for (const role of ['general_manager', 'store_manager', 'accounts', 'agent:chief'] as const) {
      await expect(
        run(principalFor(role, [1]), approvePurchaseOrder, await orderSeen(checker, po.id)),
      ).rejects.toMatchObject({ code: 'forbidden' });
    }
    const two = await run<Ref>(manager, createPurchaseOrder, draft({ entityId: 2 }));
    await expect(
      run(managerOne, approvePurchaseOrder, await orderSeen(checker, two.id)),
    ).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'purchase_order_missing' },
    });
  });
});

/** An order's state and approver as stored, and how many times its approval was announced. */
async function approvalOf(poId: string) {
  const [row] = await asMigrator(
    (m) => m<{ state: string; approved_by: string | null; announced: number }[]>`
      select p.state, p.approved_by,
             (select count(*)::int from outbox_events e
               where e.aggregate_id = p.id::text and e.type = 'procurement.po.approved') as announced
        from purchase_orders p where p.id = ${poId}`,
  );
  return row;
}

describe('procurement.po.approve: the order the approver was shown', () => {
  const CHANGED = { code: 'conflict', details: { reason: 'concurrent_change' } };
  const NOT_APPROVED = { state: 'draft', approved_by: null, announced: 0 };

  /** Drafts an order, has it changed after the checker read it, and approves as they read it. */
  async function changedUnderTheQuestion(change: (po: Ref) => Promise<unknown>): Promise<Ref> {
    const po = await run<Ref>(manager, createPurchaseOrder, draft());
    const seen = await orderSeen(checker, po.id);
    expect(seen.seenTotal).toBe('1180.00');
    await change(po);
    await expect(run(checker, approvePurchaseOrder, seen)).rejects.toMatchObject(CHANGED);
    // An Executive, whom no limit holds, is refused the same way.
    await expect(run(executive, approvePurchaseOrder, seen)).rejects.toMatchObject(CHANGED);
    expect(await approvalOf(po.id)).toEqual(NOT_APPROVED);
    return po;
  }
  const relined = (line: Record<string, unknown>) => (po: Ref) =>
    run(manager, updatePurchaseOrder, {
      purchaseOrderId: po.id,
      lines: [{ itemId: f.cable, ...line }],
    });

  it('refuses a quantity changed since, then approves the order as it is read again', async () => {
    const po = await changedUnderTheQuestion(relined({ qty: '40' }));
    const again = await orderSeen(checker, po.id);
    expect(again.seenTotal).toBe('4720.00');
    await run(checker, approvePurchaseOrder, again);
    expect(await approvalOf(po.id)).toEqual({
      state: 'approved',
      approved_by: checker.id,
      announced: 1,
    });
  });

  it('refuses a rate changed since', async () => {
    const po = await changedUnderTheQuestion(relined({ qty: '10', rate: '101' }));
    expect((await orderSeen(checker, po.id)).seenTotal).toBe('1192.00');
  });

  it('refuses a GST rate changed since', async () => {
    const setTax = (pct: number) =>
      asMigrator((m) => m`update tax_rates set rate_pct = ${pct} where item_id = ${f.cable}`);
    try {
      const po = await changedUnderTheQuestion(async (order) => {
        await setTax(28);
        // The draft takes the rate in force when its lines are saved again.
        await relined({ qty: '10' })(order);
      });
      expect((await orderSeen(checker, po.id)).seenTotal).toBe('1280.00');
    } finally {
      await setTax(18);
    }
  });

  it('refuses a change that leaves the total as it was', async () => {
    const po = await changedUnderTheQuestion(relined({ qty: '20', rate: '50' }));
    expect((await orderSeen(checker, po.id)).seenTotal).toBe('1180.00');
  });

  it('refuses another total than the order’s, and checks the limit on the real one', async () => {
    const po = await run<Ref>(manager, createPurchaseOrder, draft());
    await relined({ qty: '10', rate: '20000' })(po);
    const seen = await orderSeen(checker, po.id);
    expect(seen.seenTotal).toBe('236000.00');
    // A total below the limit named for an order above it approves nothing.
    await expect(
      run(checker, approvePurchaseOrder, { ...seen, seenTotal: '1180.00' }),
    ).rejects.toMatchObject(CHANGED);
    await expect(run(checker, approvePurchaseOrder, seen)).rejects.toMatchObject({
      code: 'forbidden',
      details: { reason: 'po_approval_limit' },
    });
    expect(await approvalOf(po.id)).toEqual(NOT_APPROVED);
  });

  it('refuses an approval that does not say what was seen', async () => {
    const po = await run<Ref>(manager, createPurchaseOrder, draft());
    const seen = await orderSeen(checker, po.id);
    for (const input of [
      { purchaseOrderId: po.id },
      { purchaseOrderId: po.id, seenTotal: seen.seenTotal },
      { ...seen, seenUpdatedAt: null },
    ]) {
      await expect(run(checker, approvePurchaseOrder, input)).rejects.toMatchObject({
        code: 'validation_failed',
      });
    }
    expect(await approvalOf(po.id)).toEqual(NOT_APPROVED);
  });

  it('approves once when two approvers press at once', async () => {
    const po = await run<Ref>(manager, createPurchaseOrder, draft());
    const seen = await orderSeen(checker, po.id);
    const results = await Promise.allSettled([
      run(checker, approvePurchaseOrder, seen),
      run(executive, approvePurchaseOrder, seen),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(results.find((r) => r.status === 'rejected')?.reason).toMatchObject(CHANGED);
    expect(await approvalOf(po.id)).toMatchObject({ state: 'approved', announced: 1 });
  });

  it('refuses an agent and a role without the permission before it looks at the order', async () => {
    const po = await run<Ref>(manager, createPurchaseOrder, draft());
    const stale = { ...(await orderSeen(checker, po.id)), seenTotal: '1.00' };
    for (const role of ['agent:chief', 'agent:sizing', 'general_manager', 'accounts'] as const) {
      await expect(run(principalFor(role, [1]), approvePurchaseOrder, stale)).rejects.toMatchObject(
        { code: 'forbidden' },
      );
    }
  });

  it('keeps the total seen out of the audit row', async () => {
    const po = await run<Ref>(manager, createPurchaseOrder, draft());
    const seen = await orderSeen(checker, po.id);
    const recorded = memoryAuditSink();
    await asPrincipal(checker, (context) =>
      runCommand(approvePurchaseOrder, { context, audit: recorded, outbox }, seen),
    );
    expect(recorded.records).toHaveLength(1);
    expect(withoutIds(recorded.records)).not.toMatch(/1180|seenTotal/);
  });
});

describe('procurement.po.send / cancel / close', () => {
  it('sends by email to a vendor’s person, announcing whom without a rate', async () => {
    const po = await run<Ref>(manager, createPurchaseOrder, draft());
    await run(checker, approvePurchaseOrder, await orderSeen(checker, po.id));
    const emitted = memoryOutboxSink();
    const sent = (await asPrincipal(manager, (context) =>
      runCommand(
        sendPurchaseOrder,
        { context, audit, outbox: emitted },
        {
          purchaseOrderId: po.id,
          via: 'email',
          vendorContactId: contact,
        },
      ),
    )) as Ref;
    expect(sent.state).toBe('sent');
    expect(emitted.records[0]).toMatchObject({
      type: 'procurement.po.sent',
      payload: { via: 'email', vendorContactId: contact, sentBy: manager.id },
    });
  });

  it('cancels with a reason and refuses one without', async () => {
    const po = await run<Ref>(manager, createPurchaseOrder, draft());
    await expect(
      run(manager, cancelPurchaseOrder, { purchaseOrderId: po.id, reason: ' ' }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
    await expect(
      run(manager, cancelPurchaseOrder, { purchaseOrderId: po.id, reason: 'Vendor out of stock' }),
    ).resolves.toMatchObject({ state: 'cancelled' });
    await expect(
      run(manager, closePurchaseOrder, { purchaseOrderId: po.id, reason: 'x' }),
    ).rejects.toMatchObject({ details: { reason: 'purchase_order_transition_not_allowed' } });
  });

  it('are refused without procurement.po.write, and in another company', async () => {
    const two = await run<Ref>(manager, createPurchaseOrder, draft({ entityId: 2 }));
    await run(checker, approvePurchaseOrder, await orderSeen(checker, two.id));
    for (const command of [sendPurchaseOrder, cancelPurchaseOrder, closePurchaseOrder]) {
      const input = { purchaseOrderId: two.id, via: 'by_hand', reason: 'x' };
      const body =
        command === sendPurchaseOrder
          ? { purchaseOrderId: two.id, via: 'by_hand' }
          : { purchaseOrderId: two.id, reason: input.reason };
      await expect(run(principalFor('store_manager', [2]), command, body)).rejects.toMatchObject({
        code: 'forbidden',
      });
      // Another company's order is not there to act on.
      await expect(run(managerOne, command, body)).rejects.toMatchObject({ code: 'not_found' });
    }
  });
});

describe('procurement.grn.post', () => {
  it('refuses a receipt of a tracked item with one serial missing (INV-04)', async () => {
    const po = await sentOrder([{ itemId: f.pump, qty: '3', rate: '1500' }]);
    const lines = await lineIds(po.id);
    await expect(
      run(manager, postGoodsReceipt, {
        purchaseOrderId: po.id,
        seen: await receivedSeen(po.id),
        lines: [{ poLineId: lines[f.pump], qty: '3', serialNos: [`A-${f.tag}-1`, `A-${f.tag}-2`] }],
      }),
    ).rejects.toMatchObject({
      code: 'validation_failed',
      details: { reason: 'goods_receipt_serial_missing', missing: 1 },
    });
    const [receipts] = await asMigrator(
      (m) =>
        m<{ n: number }[]>`select count(*)::int as n from goods_receipts where po_id = ${po.id}`,
    );
    expect(receipts?.n).toBe(0);
  });

  it('refuses a repeated serial, one off the item’s pattern, and more than the order expects', async () => {
    const po = await sentOrder([
      { itemId: patterned, qty: '2', rate: '900' },
      { itemId: f.cable, qty: '5', rate: '10' },
    ]);
    const lines = await lineIds(po.id);
    const post = async (line: Record<string, unknown>) =>
      run(manager, postGoodsReceipt, {
        purchaseOrderId: po.id,
        seen: await receivedSeen(po.id),
        lines: [line],
      });
    await expect(
      post({ poLineId: lines[patterned], qty: '2', serialNos: ['PMP-0001', 'pmp-0001'] }),
    ).rejects.toMatchObject({ details: { reason: 'goods_receipt_serial_repeated' } });
    await expect(
      post({ poLineId: lines[patterned], qty: '2', serialNos: ['PMP-0001', '4006381333931'] }),
    ).rejects.toMatchObject({
      details: { reason: 'goods_receipt_serial_pattern', serialNo: '4006381333931' },
    });
    await expect(post({ poLineId: lines[f.cable], qty: '6' })).rejects.toMatchObject({
      details: { reason: 'goods_receipt_over_order' },
    });
    await expect(
      post({ poLineId: lines[f.cable], qty: '5', binId: f.otherBin }),
    ).rejects.toMatchObject({
      details: { reason: 'goods_receipt_bin_unusable' },
    });
  });

  it('is refused without procurement.grn.write, and in another company', async () => {
    const po = await sentOrder([{ itemId: f.cable, qty: '5', rate: '10' }], 2);
    const lines = await lineIds(po.id);
    const input = {
      purchaseOrderId: po.id,
      seen: await receivedSeen(po.id),
      lines: [{ poLineId: lines[f.cable], qty: '1' }],
    };
    for (const role of ['general_manager', 'store_manager', 'accounts', 'agent:sizing'] as const) {
      await expect(run(principalFor(role, [2]), postGoodsReceipt, input)).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    await expect(run(managerOne, postGoodsReceipt, input)).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('moves goods in at the order’s rate and revalues the moving average (question 2 (a))', async () => {
    // 10 metres on hand at ₹100.0000, then 30 received at ₹200: (10 × 100 + 30 × 200) / 40 = 175.
    await asPrincipal(executive, (context) =>
      stockMove(context.tx, [
        {
          reason: 'adjust_gain',
          entityId: 1,
          itemId: meter,
          toBinId: f.binA,
          qty: '10',
          unitCost: '100.0000',
          note: 'Opening count of the test',
        },
      ]),
    );
    expect(await averageOf(1, meter)).toMatchObject({ avg: '100.0000' });
    // A coil of 100 metres at ₹20,000 is ₹200 a metre; 0.3 coils are 30 metres.
    const po = await sentOrder([{ itemId: meter, qty: '0.3', rate: '20000' }]);
    const lines = await lineIds(po.id);
    const emitted = memoryOutboxSink();
    const recorded = memoryAuditSink();
    const seen = await receivedSeen(po.id);
    const receipt = (await asPrincipal(manager, (context) =>
      runCommand(
        postGoodsReceipt,
        { context, audit: recorded, outbox: emitted },
        {
          purchaseOrderId: po.id,
          seen,
          vendorInvoiceNo: 'INV-77',
          lines: [{ poLineId: lines[meter], qty: '0.3' }],
        },
      ),
    )) as ReceiptRef;
    expect(receipt).toMatchObject({
      state: 'posted',
      purchaseOrderState: 'received',
      movementCount: 1,
    });
    expect(receipt.grnNo).toMatch(/\/GRN\/\d{4}-\d{2}\/\d{4}$/);
    expect(await onHand(1, f.receiving, meter)).toBe('30.000');
    expect(await averageOf(1, meter)).toMatchObject({ avg: '175.0000' });
    const [movement] = await asMigrator(
      (m) => m<{ id: string }[]>`select id from stock_movements where ref_id = ${receipt.id}`,
    );
    expect(await costOf(movement?.id ?? '')).toBe('200.0000');
    const [kept] = await asMigrator(
      (m) => m<{ unit_rate: string }[]>`
        select x.unit_rate::text from goods_receipt_line_rates x
          join goods_receipt_lines l on l.id = x.receipt_line_id where l.receipt_id = ${receipt.id}`,
    );
    expect(kept?.unit_rate).toBe('20000.0000');
    expect(emitted.records.map((e) => e.type)).toEqual([
      'inventory.stock.moved',
      'procurement.receipt.posted',
    ]);
    expect(withoutIds([emitted.records, recorded.records])).not.toMatch(/20000|cost|rate/i);
  });

  it('brings every serial in, recorded against its vendor and receipt line', async () => {
    const po = await sentOrder([{ itemId: f.pump, qty: '3', rate: '1500' }]);
    const lines = await lineIds(po.id);
    const serials = [1, 2, 3].map((n) => `R-${f.tag}-${String(n)}`);
    const first = await run<ReceiptRef>(manager, postGoodsReceipt, {
      purchaseOrderId: po.id,
      seen: await receivedSeen(po.id),
      lines: [{ poLineId: lines[f.pump], qty: '2', serialNos: serials.slice(0, 2) }],
    });
    expect(first).toMatchObject({ purchaseOrderState: 'partially_received', movementCount: 2 });
    const serial = await serialOf(f.pump, serials[0] ?? '');
    expect(serial).toMatchObject({ state: 'in_stock', binId: f.receiving });
    const [facts] = await asMigrator(
      (m) => m<{ vendor_id: string; receipt_line_id: string | null }[]>`
        select vendor_id, receipt_line_id from serials where id = ${serial?.id ?? ''}`,
    );
    expect(facts?.vendor_id).toBe(vendor);
    expect(facts?.receipt_line_id).not.toBeNull();
    // A number the item already has is refused.
    await expect(
      run(manager, postGoodsReceipt, {
        purchaseOrderId: po.id,
        seen: await receivedSeen(po.id),
        lines: [{ poLineId: lines[f.pump], qty: '1', serialNos: [serials[0]] }],
      }),
    ).rejects.toMatchObject({ details: { reason: 'goods_receipt_serial_taken' } });
    const rest = await run<ReceiptRef>(manager, postGoodsReceipt, {
      purchaseOrderId: po.id,
      seen: await receivedSeen(po.id),
      lines: [{ poLineId: lines[f.pump], qty: '1', serialNos: [serials[2]] }],
    });
    expect(rest.purchaseOrderState).toBe('received');
  });
});

describe('procurement.grn.post: what was in when the person began to count', () => {
  /** What a refused receipt tells: what changed, and by whom. */
  async function told(pressed: Promise<unknown>): Promise<AsReadChange> {
    const error: unknown = await pressed.then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toMatchObject({ code: 'conflict', details: { reason: 'changed_since_read' } });
    return AsReadChange.parse((error as { details: { asRead: unknown } }).details.asRead);
  }
  const count = (poLineId: string | undefined, qty: string) => ({ lines: [{ poLineId, qty }] });
  const inAll = async (poId: string) =>
    asMigrator(
      async (m) =>
        (
          await m<{ n: string }[]>`
            select coalesce(sum(l.stock_qty), 0)::text as n
              from goods_receipt_lines l join goods_receipts r on r.id = l.receipt_id
             where r.po_id = ${poId} and r.state = 'posted'`
        )[0]?.n,
    );
  async function ordered(qty = '10') {
    const po = await sentOrder([{ itemId: f.cable, qty, rate: '10' }]);
    const line = (await lineIds(po.id))[f.cable] ?? '';
    return { po, line, seen: await receivedSeen(po.id) };
  }

  it('counts one delivery once when two people counted it, and says who saved it', async () => {
    const { po, line, seen } = await ordered();
    expect(seen.received).toEqual([{ poLineId: line, qty: '0.000' }]);
    const press = (who: Principal, from: unknown, qty: string) =>
      run(who, postGoodsReceipt, { purchaseOrderId: po.id, seen: from, ...count(line, qty) });
    await press(checker, seen, '4');
    const change = await told(press(manager, seen, '4'));
    expect(change).toMatchObject({
      changed: ['received'],
      by: { kind: 'person', name: 'test inventory_manager' },
      now: { received: [{ poLineId: line, qty: '4.000' }] },
    });
    expect(await inAll(po.id)).toBe('4.000');

    // Asked again with what is in now, the count is of other goods, and it is saved.
    await press(manager, change.now, '4');
    expect(await inAll(po.id)).toBe('8.000');
  });

  it('holds the second of two who save at once to what the first brought in', async () => {
    const { po, line, seen } = await ordered();
    const input = { purchaseOrderId: po.id, seen, ...count(line, '4') };
    const first = await heldCommand(checker, postGoodsReceipt, input);
    const met = await meets(first, () => run(manager, postGoodsReceipt, input));
    expect(met).toMatchObject({ waited: true, refused: 'changed_since_read' });
    expect(await inAll(po.id)).toBe('4.000');
  });

  it('says who received the rest, not that the order cannot do it', async () => {
    const { po, line, seen } = await ordered('5');
    const input = { purchaseOrderId: po.id, seen, ...count(line, '5') };
    await run(checker, postGoodsReceipt, input);
    const change = await told(run(manager, postGoodsReceipt, input));
    expect(change.by).toMatchObject({ kind: 'person' });
    // Known to be in, the order waits for nothing more.
    await expect(
      run(manager, postGoodsReceipt, { ...input, seen: change.now }),
    ).rejects.toMatchObject({ details: { reason: 'goods_receipt_over_order' } });
  });

  it('names who received last, not who received first', async () => {
    const { po, line, seen } = await ordered();
    await run(executive, postGoodsReceipt, { purchaseOrderId: po.id, seen, ...count(line, '2') });
    await run(checker, postGoodsReceipt, {
      purchaseOrderId: po.id,
      seen: await receivedSeen(po.id),
      ...count(line, '3'),
    });
    const change = await told(
      run(manager, postGoodsReceipt, { purchaseOrderId: po.id, seen, ...count(line, '1') }),
    );
    expect(change.by).toEqual({ kind: 'person', name: 'test inventory_manager' });
    expect(change.now).toEqual({ received: [{ poLineId: line, qty: '5.000' }] });
  });

  it('tells of a receipt taken back meanwhile, and by whom', async () => {
    const { po, line, seen } = await ordered();
    const receipt = await run<ReceiptRef>(manager, postGoodsReceipt, {
      purchaseOrderId: po.id,
      seen,
      ...count(line, '3'),
    });
    const counted = await receivedSeen(po.id);
    await run(executive, reverseGoodsReceipt, { receiptId: receipt.id, reason: 'Counted wrong' });
    const change = await told(
      run(manager, postGoodsReceipt, {
        purchaseOrderId: po.id,
        seen: counted,
        ...count(line, '7'),
      }),
    );
    expect(change.by).toEqual({ kind: 'person', name: 'test executive' });
    expect(change.now).toEqual({ received: [{ poLineId: line, qty: '0.000' }] });
  });

  it('asks for what was read, and gives the page each receipt with who saved it and when', async () => {
    const { po, line, seen } = await ordered();
    await expect(
      run(manager, postGoodsReceipt, { purchaseOrderId: po.id, ...count(line, '1') }),
    ).rejects.toMatchObject({ code: 'conflict', details: { reason: 'conflict' } });
    const receipt = await run<ReceiptRef>(checker, postGoodsReceipt, {
      purchaseOrderId: po.id,
      seen,
      ...count(line, '2.5'),
    });
    const page = () =>
      asPrincipal(manager, (ctx) => getReceiveGoods(ctx, { purchaseOrderId: po.id }));
    expect((await page()).receipts).toMatchObject([
      {
        id: receipt.id,
        grnNo: receipt.grnNo,
        state: 'posted',
        byName: 'test inventory_manager',
        lines: [{ poLineId: line, qty: '2.500' }],
      },
    ]);
    await run(executive, reverseGoodsReceipt, { receiptId: receipt.id, reason: 'Counted wrong' });
    expect((await page()).receipts).toMatchObject([
      { id: receipt.id, state: 'reversed', byName: 'test executive' },
    ]);
  });
});

describe('procurement.grn.reverse', () => {
  it('takes a whole receipt back out while nothing has moved on, restoring the average', async () => {
    // 2 metres at ₹50, then 8 received at ₹64: (100 + 512) / 10 = 61.2; reversed, back to 50.
    await asPrincipal(executive, (context) =>
      stockMove(context.tx, [
        {
          reason: 'adjust_gain',
          entityId: 4,
          itemId: f.cable,
          toBinId: f.binA,
          qty: '2',
          unitCost: '50.0000',
        },
      ]),
    );
    const po = await sentOrder([{ itemId: f.cable, qty: '8', rate: '64' }], 4);
    const lines = await lineIds(po.id);
    const receipt = await run<ReceiptRef>(manager, postGoodsReceipt, {
      purchaseOrderId: po.id,
      seen: await receivedSeen(po.id),
      lines: [{ poLineId: lines[f.cable], qty: '8', binId: f.binB }],
    });
    expect((await averageOf(4, f.cable)).avg).toBe('61.2000');
    const reversed = await run<ReceiptRef>(manager, reverseGoodsReceipt, {
      receiptId: receipt.id,
      reason: 'Posted against the wrong order',
    });
    expect(reversed).toMatchObject({ state: 'reversed', purchaseOrderState: 'sent' });
    expect(await onHand(4, f.binB, f.cable)).toBe('0.000');
    expect((await averageOf(4, f.cable)).avg).toBe('50.0000');
    await expect(
      run(manager, reverseGoodsReceipt, { receiptId: receipt.id, reason: 'Again' }),
    ).rejects.toMatchObject({ details: { reason: 'goods_receipt_reversed' } });
  });

  it('takes a tracked receipt back out and receives the same serials again', async () => {
    const po = await sentOrder([{ itemId: f.pump, qty: '2', rate: '1500' }]);
    const lines = await lineIds(po.id);
    const numbers = [`V-${f.tag}-1`, `V-${f.tag}-2`];
    const receipt = await run<ReceiptRef>(manager, postGoodsReceipt, {
      purchaseOrderId: po.id,
      seen: await receivedSeen(po.id),
      lines: [{ poLineId: lines[f.pump], qty: '2', serialNos: numbers }],
    });
    await run(manager, reverseGoodsReceipt, { receiptId: receipt.id, reason: 'Wrong order' });
    expect(await serialOf(f.pump, numbers[0] ?? '')).toMatchObject({
      state: 'scrapped',
      binId: null,
    });
    const again = await run<ReceiptRef>(manager, postGoodsReceipt, {
      purchaseOrderId: po.id,
      seen: await receivedSeen(po.id),
      lines: [{ poLineId: lines[f.pump], qty: '2', serialNos: numbers }],
    });
    expect(again).toMatchObject({ purchaseOrderState: 'received', movementCount: 2 });
    expect(await serialOf(f.pump, numbers[1] ?? '')).toMatchObject({ state: 'in_stock' });
  });

  /** Orders of an item of its own, received into one bin, so the average starts from nothing. */
  async function receivedInto(
    bin: string,
    parts: { rate: string; qty: string[]; pack?: string }[],
  ) {
    const item = newId();
    made.push(item);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`
          insert into items (id, sku, name, category, hsn, unit, purchase_unit, purchase_unit_factor,
                             is_serial_tracked, is_active)
          values (${item}, ${`PR-${item.slice(-12)}`}, ${`PO bolt ${item.slice(-12)}`}, 'other', '8544',
                  'nos', ${parts[0]?.pack === undefined ? null : 'set'}, ${parts[0]?.pack ?? null},
                  false, true)`;
        await tx`insert into tax_rates (id, item_id, rate_pct, effective_from)
                 values (${newId()}, ${item}, 18, '2020-01-01')`;
      }),
    );
    const receipts: string[] = [];
    const orders: string[] = [];
    for (const part of parts) {
      const all = part.qty.reduce((sum, qty) => sum + Number(qty), 0);
      const po = await sentOrder([{ itemId: item, qty: String(all), rate: part.rate }]);
      orders.push(po.id);
      const lines = await lineIds(po.id);
      for (const qty of part.qty) {
        const receipt = await run<ReceiptRef>(manager, postGoodsReceipt, {
          purchaseOrderId: po.id,
          seen: await receivedSeen(po.id),
          lines: [{ poLineId: lines[item], qty, binId: bin }],
        });
        receipts.push(receipt.id);
      }
    }
    const takeBack = (n: number) =>
      run<ReceiptRef>(manager, reverseGoodsReceipt, {
        receiptId: receipts[n],
        reason: 'Counted wrong',
      });
    return { item, orders, takeBack };
  }

  it.each([
    ['the first and then the second', [0, 1]],
    ['the second and then the first', [1, 0]],
  ])('takes back two receipts of one order in one bin, %s', async (_, sequence) => {
    const { item, orders, takeBack } = await receivedInto(f.binA, [
      { rate: '40', qty: ['3', '3'] },
    ]);
    expect(await onHand(1, f.binA, item)).toBe('6.000');
    expect(await takeBack(sequence[0] ?? 0)).toMatchObject({
      purchaseOrderState: 'partially_received',
    });
    expect(await takeBack(sequence[1] ?? 0)).toMatchObject({ purchaseOrderState: 'sent' });
    expect(await onHand(1, f.binA, item)).toBe('0.000');
    const [line] = await asMigrator(
      (m) => m<{ qty: string }[]>`
        select qty_received::text as qty from po_lines where po_id = ${orders[0] ?? ''}`,
    );
    expect(line?.qty).toBe('0.000');
  });

  it('takes back receipts of other orders and rates in one bin, the average following each', async () => {
    // Packs of 6 at ₹60, ₹90 and ₹120 a pack: ₹10, ₹15 and ₹20 each.
    const { item, takeBack } = await receivedInto(f.binA, [
      { rate: '60', qty: ['1'], pack: '6' },
      { rate: '90', qty: ['2'], pack: '6' },
      { rate: '120', qty: ['1'], pack: '6' },
    ]);
    // (6 × 10 + 12 × 15 + 6 × 20) / 24 = 15.
    expect(await onHand(1, f.binA, item)).toBe('24.000');
    expect((await averageOf(1, item)).avg).toBe('15.0000');
    await takeBack(1); // (60 + 120) / 12 = 15
    expect((await averageOf(1, item)).avg).toBe('15.0000');
    await takeBack(0); // 120 / 6 = 20
    expect(await onHand(1, f.binA, item)).toBe('6.000');
    expect((await averageOf(1, item)).avg).toBe('20.0000');
    await takeBack(2);
    expect(await onHand(1, f.binA, item)).toBe('0.000');
  });

  it('still refuses both when goods of the bin went on, also after a receipt was taken back', async () => {
    const { item, takeBack } = await receivedInto(f.binA, [{ rate: '40', qty: ['3', '3', '3'] }]);
    await takeBack(0);
    await asPrincipal(manager, (context) =>
      stockMove(context.tx, [
        {
          reason: 'transfer',
          entityId: 1,
          itemId: item,
          fromBinId: f.binA,
          toBinId: f.binB,
          qty: '1',
        },
      ]),
    );
    for (const n of [1, 2]) {
      await expect(takeBack(n)).rejects.toMatchObject({
        details: { reason: 'goods_receipt_moved_on' },
      });
    }
    expect(await onHand(1, f.binA, item)).toBe('5.000');
  });

  describe('a movement of its goods that was itself reversed', () => {
    /** Three bolts in bin A, one of them moved as `line` says, and the undoing of a movement. */
    async function movedOnce(line: Omit<StockMovementLine, 'entityId' | 'itemId'>) {
      const received = await receivedInto(f.binA, [{ rate: '40', qty: ['3'] }]);
      const { item } = received;
      const move = async (of: Omit<StockMovementLine, 'entityId' | 'itemId'>) => {
        const [id] = await asPrincipal(manager, (context) =>
          stockMove(context.tx, [{ ...of, entityId: 1, itemId: item }]),
        );
        return id ?? '';
      };
      const first = await move(line);
      const reverse = (movementId: string) =>
        run(manager, reverseStock, { entityId: 1, movementId, note: 'Moved by mistake' });
      return { ...received, move, first, reverse };
    }
    const out = { reason: 'transfer', qty: '1' } as const;

    it.each([
      ['a transfer', () => ({ ...out, fromBinId: f.binA, toBinId: f.binB })],
      [
        'a loss',
        () => ({ reason: 'adjust_loss' as const, fromBinId: f.binA, qty: '1', note: 'Not found' }),
      ],
    ])('no longer stops the receipt: %s', async (_, line) => {
      const { item, takeBack, first, reverse } = await movedOnce(line());
      await expect(takeBack(0)).rejects.toMatchObject({
        details: { reason: 'goods_receipt_moved_on' },
      });
      await reverse(first);
      expect(await takeBack(0)).toMatchObject({ state: 'reversed', purchaseOrderState: 'sent' });
      expect(await onHand(1, f.binA, item)).toBe('0.000');
      expect(await onHand(1, f.binB, item)).toBe('0.000');
    });

    it('leaves goods carried out and back by hand in the way, and names the movement to reverse', async () => {
      const { item, takeBack, move, first, reverse } = await movedOnce({
        ...out,
        fromBinId: f.binA,
        toBinId: f.binB,
      });
      const back = await move({ ...out, fromBinId: f.binB, toBinId: f.binA });
      expect(await onHand(1, f.binA, item)).toBe('3.000');
      const codes = await asMigrator(
        (m) => m<{ id: string; code: string }[]>`
          select id, code from bins where id in (${f.binA}, ${f.binB})`,
      );
      const code = (id: string) => codes.find((bin) => bin.id === id)?.code;
      await expect(takeBack(0)).rejects.toMatchObject({
        details: {
          reason: 'goods_receipt_moved_on',
          movedOn: {
            item: `PO bolt ${item.slice(-12)}`,
            unit: 'nos',
            qty: '1.000',
            serialNo: null,
            reason: 'transfer',
            from: code(f.binA),
            to: code(f.binB),
            byHand: true,
          },
        },
      });
      // What the sentence says to do: the newest movement first, then the one it names.
      await reverse(back);
      await reverse(first);
      expect(await takeBack(0)).toMatchObject({ purchaseOrderState: 'sent' });
      expect(await onHand(1, f.binA, item)).toBe('0.000');
    });

    it('stops it by another movement still, the newest of those that stand', async () => {
      const { takeBack, move, first, reverse } = await movedOnce({
        ...out,
        fromBinId: f.binA,
        toBinId: f.binB,
      });
      await move({ reason: 'adjust_loss', fromBinId: f.binA, qty: '2', note: 'Not found' });
      await reverse(first);
      await expect(takeBack(0)).rejects.toMatchObject({
        details: { movedOn: { qty: '2.000', reason: 'adjust_loss', to: null, byHand: true } },
      });
    });

    it('holds for a serial number too', async () => {
      const po = await sentOrder([{ itemId: f.pump, qty: '1', rate: '1500' }]);
      const lines = await lineIds(po.id);
      const serialNo = `V-${f.tag}-moved`;
      const receipt = await run<ReceiptRef>(manager, postGoodsReceipt, {
        purchaseOrderId: po.id,
        seen: await receivedSeen(po.id),
        lines: [{ poLineId: lines[f.pump], qty: '1', binId: f.binA, serialNos: [serialNo] }],
      });
      const serial = async (toBinId: string, fromBinId: string) =>
        (
          await asPrincipal(manager, (context) =>
            stockMove(context.tx, [
              {
                reason: 'transfer',
                entityId: 1,
                itemId: f.pump,
                serialNo,
                fromBinId,
                toBinId,
                qty: '1',
              },
            ]),
          )
        )[0] ?? '';
      const takeBack = () =>
        run<ReceiptRef>(manager, reverseGoodsReceipt, { receiptId: receipt.id, reason: 'Wrong' });
      const reverse = (movementId: string) =>
        run(manager, reverseStock, { entityId: 1, movementId, note: 'Moved by mistake' });
      const away = await serial(f.binB, f.binA);
      const back = await serial(f.binA, f.binB);
      await expect(takeBack()).rejects.toMatchObject({
        details: { reason: 'goods_receipt_moved_on', movedOn: { serialNo, reason: 'transfer' } },
      });
      await reverse(back);
      await expect(takeBack()).rejects.toMatchObject({
        details: { reason: 'goods_receipt_moved_on', movedOn: { serialNo } },
      });
      await reverse(away);
      expect(await takeBack()).toMatchObject({ purchaseOrderState: 'sent' });
      expect(await serialOf(f.pump, serialNo)).toMatchObject({ state: 'scrapped', binId: null });
    });

    it('names no movement to somebody who may not read the stock', async () => {
      const { item, orders } = await movedOnce({ ...out, fromBinId: f.binA, toBinId: f.binB });
      const [receipt] = await asMigrator(
        (m) => m<{ id: string }[]>`
          select id from goods_receipts where po_id = ${orders[0] ?? ''}`,
      );
      const blind: Principal = {
        ...manager,
        permissions: manager.permissions.filter((g) => g.key !== 'inventory.stock.read'),
      };
      const refused: unknown = await run(blind, reverseGoodsReceipt, {
        receiptId: receipt?.id,
        reason: 'Counted wrong',
      }).catch((e: unknown) => e);
      expect(refused).toMatchObject({ details: { reason: 'goods_receipt_moved_on' } });
      expect((refused as { details: object }).details).not.toHaveProperty('movedOn');
      expect(await onHand(1, f.binA, item)).toBe('2.000');
    });
  });

  it('refuses a reversal once the receipt’s stock has moved on', async () => {
    const po = await sentOrder([{ itemId: f.cable, qty: '4', rate: '50' }]);
    const lines = await lineIds(po.id);
    const receipt = await run<ReceiptRef>(manager, postGoodsReceipt, {
      purchaseOrderId: po.id,
      seen: await receivedSeen(po.id),
      lines: [{ poLineId: lines[f.cable], qty: '4' }],
    });
    await asPrincipal(manager, (context) =>
      stockMove(context.tx, [
        {
          reason: 'transfer',
          entityId: 1,
          itemId: f.cable,
          fromBinId: f.receiving,
          toBinId: f.binA,
          qty: '1',
        },
      ]),
    );
    await expect(
      run(manager, reverseGoodsReceipt, { receiptId: receipt.id, reason: 'Wrong order' }),
    ).rejects.toMatchObject({ details: { reason: 'goods_receipt_moved_on' } });
  });

  it('is refused without procurement.grn.write, and in another company', async () => {
    // A real receipt of company 2 (review finding 7).
    const po = await sentOrder([{ itemId: f.cable, qty: '2', rate: '30' }], 2);
    const lines = await lineIds(po.id);
    const { id: receiptId } = await run<ReceiptRef>(manager, postGoodsReceipt, {
      purchaseOrderId: po.id,
      seen: await receivedSeen(po.id),
      lines: [{ poLineId: lines[f.cable], qty: '2' }],
    });
    for (const role of ['general_manager', 'store_manager', 'agent:chief'] as const) {
      await expect(
        run(principalFor(role, [2]), reverseGoodsReceipt, { receiptId, reason: 'x' }),
      ).rejects.toMatchObject({ code: 'forbidden' });
    }
    // Company 1's Inventory Manager does not find company 2's receipt to reverse.
    await expect(
      run(managerOne, reverseGoodsReceipt, { receiptId, reason: 'x' }),
    ).rejects.toMatchObject({ code: 'not_found', details: { reason: 'goods_receipt_missing' } });
    const [kept] = await asMigrator(
      (m) => m<{ state: string }[]>`select state from goods_receipts where id = ${receiptId}`,
    );
    expect(kept?.state).toBe('posted');
  });

  /** A sent order of 4 metres of cable for company 3, received into bin B. */
  async function receivedIntoB(): Promise<ReceiptRef> {
    const po = await sentOrder([{ itemId: f.cable, qty: '4', rate: '50' }], 3);
    const lines = await lineIds(po.id);
    return run<ReceiptRef>(manager, postGoodsReceipt, {
      purchaseOrderId: po.id,
      seen: await receivedSeen(po.id),
      lines: [{ poLineId: lines[f.cable], qty: '4', binId: f.binB }],
    });
  }
  /** One metre of company 3's cable lost out of bin B. */
  const lossFromB = () => ({
    reason: 'adjust_loss' as const,
    entityId: 3,
    itemId: f.cable,
    fromBinId: f.binB,
    qty: '1',
    note: 'Cut length found short',
  });

  it('refuses a reversal after an issue whose transaction began before the receipt (review finding 6)', async () => {
    // Stock enough in the bin that the receipt's quantity stays there after the issue: only the
    // issue's being after the receipt refuses the reversal.
    await asPrincipal(executive, (context) =>
      stockMove(context.tx, [
        {
          reason: 'adjust_gain',
          entityId: 3,
          itemId: f.cable,
          toBinId: f.binB,
          qty: '5',
          unitCost: '50.0000',
        },
      ]),
    );
    let begun!: () => void;
    const started = new Promise<void>((resolve) => {
      begun = resolve;
    });
    let go!: () => void;
    const received = new Promise<void>((resolve) => {
      go = resolve;
    });
    // The issue's transaction starts (and so its moved_at is fixed) before the receipt exists.
    const issue = asPrincipal(executive, async (context) => {
      await context.tx.execute(sql`select 1`);
      begun();
      await received;
      await stockMove(context.tx, [lossFromB()]);
    });
    await started;
    const receipt = await receivedIntoB();
    go();
    await issue;
    const moves = await asMigrator(
      (m) => m<{ reason: string; earlier: boolean }[]>`
        select m.reason, m.moved_at < (select r.moved_at from stock_movements r
                                        where r.ref_id = ${receipt.id} and r.reason = 'receipt') as earlier
          from stock_movements m
         where m.entity_id = 3 and m.item_id = ${f.cable} and m.from_bin_id = ${f.binB}
         order by m.id desc limit 1`,
    );
    // Older by moved_at, written after: the reversal must see it.
    expect(moves).toEqual([{ reason: 'adjust_loss', earlier: true }]);
    await expect(
      run(manager, reverseGoodsReceipt, { receiptId: receipt.id, reason: 'Wrong order' }),
    ).rejects.toMatchObject({ details: { reason: 'goods_receipt_moved_on' } });
  });

  it('holds a reversal behind an issue in progress from its bin, then refuses it', async () => {
    const receipt = await receivedIntoB();
    let holding!: (pid: number) => void;
    const held = new Promise<number>((resolve) => {
      holding = resolve;
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    // The issue holds the bin's balance and has not committed yet.
    const issue = asPrincipal(executive, async (context) => {
      await stockMove(context.tx, [lossFromB()]);
      const [me] = (await context.tx.execute(sql`select pg_backend_pid() as pid`)) as unknown as {
        pid: number;
      }[];
      holding(me?.pid ?? 0);
      await gate;
    });
    const issuer = await held;
    let settled = false;
    const reversal = run(manager, reverseGoodsReceipt, {
      receiptId: receipt.id,
      reason: 'Wrong order',
    })
      .then(
        () => 'reversed',
        (e: unknown) => e,
      )
      .finally(() => {
        settled = true;
      });
    try {
      // The reversal waits on a lock the issue holds (read from pg_stat_activity, review R5), so
      // a reversal that never waits fails here on any machine.
      await waitForLockWait(issuer);
      expect(settled).toBe(false);
    } finally {
      release();
      await issue;
    }
    expect(await reversal).toMatchObject({ details: { reason: 'goods_receipt_moved_on' } });
    const [kept] = await asMigrator(
      (m) => m<{ state: string }[]>`select state from goods_receipts where id = ${receipt.id}`,
    );
    expect(kept?.state).toBe('posted');
  });
});

/** Polls until a backend other than `holder` waits on a lock it holds; fails after 10 s. */
async function waitForLockWait(holder: number): Promise<void> {
  const deadline = Date.now() + 10_000;
  await asMigrator(async (m) => {
    for (;;) {
      const [row] = await m<{ waiting: number }[]>`
        select count(*)::int as waiting
          from pg_stat_activity
         where pid <> ${holder}
           and wait_event_type = 'Lock'
           and ${holder} = any (pg_blocking_pids(pid))`;
      if ((row?.waiting ?? 0) > 0) return;
      if (Date.now() > deadline) {
        throw new Error('the reversal did not wait on the issue within 10 seconds');
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  });
}

describe('reorder rules and procurement.reorder.draft', () => {
  it('sets and removes a rule, refused without procurement.po.write and in another company', async () => {
    const rule = {
      entityId: 1,
      itemId: f.pump,
      warehouseId: f.hub,
      reorderLevel: '1',
      reorderQty: '2',
    };
    await expect(
      run(principalFor('store_manager', [1]), setReorderRule, rule),
    ).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(run(managerOne, setReorderRule, { ...rule, entityId: 2 })).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(
      run(manager, setReorderRule, { ...rule, reorderQty: '1.5' }),
    ).rejects.toMatchObject({
      details: { reason: 'reorder_rule_whole_units' },
    });
    const made = await run<{ id: string; reorderLevel: string }>(manager, setReorderRule, rule);
    const again = await run<{ id: string; reorderLevel: string }>(manager, setReorderRule, {
      ...rule,
      reorderLevel: '3',
    });
    expect(again).toMatchObject({ id: made.id, reorderLevel: '3.000' });
    await expect(
      run(principalFor('general_manager', [1]), removeReorderRule, { ruleId: made.id }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    // Another company's manager finds nothing to remove.
    await expect(
      run(principalFor('inventory_manager', [2]), removeReorderRule, { ruleId: made.id }),
    ).rejects.toMatchObject({ code: 'not_found' });
    await run(manager, removeReorderRule, { ruleId: made.id });
  });

  it('drafts one order per preferred vendor and hub, with quantities and no rate, once', async () => {
    const workers = principalFor('system:workers', [1, 2, 3, 4], {
      id: SYSTEM_WORKERS_PRINCIPAL_ID,
    });
    // Company 3: nothing of these items is on hand or on order there.
    await run(manager, setReorderRule, {
      entityId: 3,
      itemId: f.cable,
      warehouseId: f.hub,
      reorderLevel: '50',
      reorderQty: '120',
    });
    await run(manager, setReorderRule, {
      entityId: 3,
      itemId: meter,
      warehouseId: f.hub,
      reorderLevel: '100',
      reorderQty: '250',
    });
    await run(manager, setReorderRule, {
      entityId: 3,
      itemId: f.pump,
      warehouseId: f.hub,
      reorderLevel: '2',
      reorderQty: '4',
    });
    await run(manager, setReorderRule, {
      entityId: 3,
      itemId: patterned,
      warehouseId: f.hub,
      reorderLevel: '2',
      reorderQty: '4',
    });
    const emitted = memoryOutboxSink();
    const out = (await asPrincipal(workers, (context) =>
      runCommand(draftReorders, { context, audit, outbox: emitted }, { entityId: 3 }),
    )) as { purchaseOrderIds: string[]; itemsWithoutVendor: number };
    expect(out.purchaseOrderIds).toHaveLength(2);
    expect(out.itemsWithoutVendor).toBe(1);
    const orders = await asMigrator(
      (m) => m<
        { id: string; vendor_id: string; state: string; source: string; drafted_by: string }[]
      >`
        select id, vendor_id, state, source, drafted_by from purchase_orders
         where id in ${m(out.purchaseOrderIds)} order by vendor_id`,
    );
    expect(orders.map((o) => [o.state, o.source, o.drafted_by])).toEqual([
      ['draft', 'reorder', workers.id],
      ['draft', 'reorder', workers.id],
    ]);
    const quantities = await asMigrator(
      (m) => m<{ item_id: string; qty: string; tax_rate_pct: string | null }[]>`
        select item_id, qty::text, tax_rate_pct::text from po_lines
         where po_id in ${m(out.purchaseOrderIds)} order by qty`,
    );
    // 250 metres in coils of 100 are 3 coils; 120 metres of cable; 4 pumps.
    expect(Object.fromEntries(quantities.map((q) => [q.item_id, q.qty]))).toEqual({
      [meter]: '3.000',
      [f.cable]: '120.000',
      [f.pump]: '4.000',
    });
    const [rates] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from po_line_rates r join po_lines l on l.id = r.po_line_id
         where l.po_id in ${m(out.purchaseOrderIds)}`,
    );
    expect(rates?.n).toBe(0);
    expect(emitted.records.map((e) => e.payload)).toEqual(
      expect.arrayContaining([expect.objectContaining({ source: 'reorder' })]),
    );
    // The company's order writers are told of a reorder draft, once; a person's order tells nobody.
    const writer = await createTestUser([{ entityId: 3, roleKey: 'inventory_manager' }]);
    const caller = await createTestUser([{ entityId: 3, roleKey: 'tele_caller_cc' }]);
    const notify = (purchaseOrderId: string, fromReorder: boolean) =>
      asPrincipal(workers, (context) =>
        runCommand(
          notifyEvent,
          { context, audit, outbox },
          {
            event: 'procurement.po.drafted',
            entityId: 3,
            eventId: newId(),
            purchaseOrderId,
            fromReorder,
          },
        ),
      );
    const firstOrder = out.purchaseOrderIds[0] ?? '';
    await notify(firstOrder, true);
    await notify(firstOrder, true);
    await notify(firstOrder, false);
    const told = await asMigrator(
      (m) => m<{ user_id: string; type: string; subject_type: string }[]>`
        select user_id, type, subject_type from notifications
         where subject_id = ${firstOrder} and user_id in (${writer.id}, ${caller.id})`,
    );
    expect(told).toEqual([
      { user_id: writer.id, type: 'reorder_drafted', subject_type: 'purchase_order' },
    ]);
    // What is now on order covers the rules: a second run drafts nothing.
    const again = (await asPrincipal(workers, (context) =>
      runCommand(draftReorders, { context, audit, outbox }, { entityId: 3 }),
    )) as { purchaseOrderIds: string[] };
    expect(again.purchaseOrderIds).toEqual([]);
  });

  it('is the platform’s only: refused to every person, an Executive included, and in another company', async () => {
    for (const who of [executive, manager, principalFor('agent:chief', [1])]) {
      await expect(run(who, draftReorders, { entityId: 1 })).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    await expect(
      run(principalFor('system:workers', [1], { id: SYSTEM_WORKERS_PRINCIPAL_ID }), draftReorders, {
        entityId: 2,
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('the purchase order’s PDF and its mail (review R2)', () => {
  // A real person sends: their address is the email's reply-to, and they are the one told.
  let buyer: { id: string; email: string };
  let buyerAsPrincipal: Principal;
  beforeAll(async () => {
    buyer = await createTestUser([{ entityId: 1, roleKey: 'inventory_manager' }]);
    buyerAsPrincipal = principalFor('inventory_manager', [1], { id: buyer.id });
  });
  const renderWorker = (entityIds: number[]) =>
    principalFor('system:workers', entityIds, { id: SYSTEM_WORKERS_PRINCIPAL_ID });
  const readPrint = (who: Principal, purchaseOrderId: string, version: 1 | 2) =>
    asPrincipal(who, (context) => purchaseOrderForPrint(context, { purchaseOrderId, version }));
  const readMailTo = (who: Principal, purchaseOrderId: string) =>
    asPrincipal(who, (context) =>
      purchaseOrderMailTo(context, {
        purchaseOrderId,
        vendorContactId: contact,
        sentBy: buyer.id,
      }),
    );
  const askPdf = (who: Principal, purchaseOrderId: string) => {
    const emitted = memoryOutboxSink();
    return asPrincipal(who, (context) =>
      runCommand(requestPurchaseOrderPdf, { context, audit, outbox: emitted }, { purchaseOrderId }),
    ).then((answer) => ({ answer, emitted: emitted.records }));
  };

  /** An approved order of 10 metres at ₹100. */
  async function approved(): Promise<Ref> {
    const po = await run<Ref>(manager, createPurchaseOrder, draft());
    return run<Ref>(checker, approvePurchaseOrder, await orderSeen(checker, po.id));
  }

  /** An approved order of 10 metres at ₹100, sent `via`. */
  async function sentVia(via: 'email' | 'by_hand'): Promise<Ref> {
    const po = await approved();
    return run<Ref>(buyerAsPrincipal, sendPurchaseOrder, {
      purchaseOrderId: po.id,
      via,
      ...(via === 'email' ? { vendorContactId: contact } : {}),
    });
  }

  it('asks the render worker for the PDF on approval, and for the cancelled one on cancelling', async () => {
    const po = await run<Ref>(manager, createPurchaseOrder, draft());
    const seen = await orderSeen(checker, po.id);
    const emitted = memoryOutboxSink();
    await asPrincipal(checker, (context) =>
      runCommand(approvePurchaseOrder, { context, audit, outbox: emitted }, seen),
    );
    const cancelled = memoryOutboxSink();
    await asPrincipal(manager, (context) =>
      runCommand(
        cancelPurchaseOrder,
        { context, audit, outbox: cancelled },
        { purchaseOrderId: po.id, reason: 'Vendor out of stock', seen: { state: 'approved' } },
      ),
    );
    const print = (version: number) => ({
      type: 'print.document.requested',
      entityId: 1,
      aggregateType: 'purchase_order',
      aggregateId: po.id,
      payload: { documentType: 'purchase_order', documentId: po.id, version, v: 1 },
    });
    expect(emitted.records).toEqual([
      expect.objectContaining({ type: 'procurement.po.approved' }),
      expect.objectContaining(print(1)),
    ]);
    expect(cancelled.records).toEqual([
      expect.objectContaining({ type: 'procurement.po.cancelled' }),
      expect.objectContaining(print(2)),
    ]);
    // A draft cancelled before approval never printed, so nothing is asked for.
    const neverApproved = await run<Ref>(manager, createPurchaseOrder, draft());
    const none = memoryOutboxSink();
    await asPrincipal(manager, (context) =>
      runCommand(
        cancelPurchaseOrder,
        { context, audit, outbox: none },
        { purchaseOrderId: neverApproved.id, reason: 'Not needed', seen: { state: 'draft' } },
      ),
    );
    expect(none.records.map((e) => e.type)).toEqual(['procurement.po.cancelled']);
  });

  it('gives the render worker an approved order with its rates, by version', async () => {
    const po = await approved();
    await asMigrator(
      (m) => m`update warehouses set address = 'Plot 9, Bagru', pin_code = '303007'
                where id = (select deliver_to_warehouse_id from purchase_orders where id = ${po.id})`,
    );
    const print = await readPrint(renderWorker([1]), po.id, 1);
    expect(print?.hub).toEqual({ addressLines: ['Plot 9, Bagru', '303007'] });
    expect(print?.order).toMatchObject({ id: po.id, state: 'approved' });
    expect(print?.order.lines).toEqual([
      expect.objectContaining({ itemId: f.cable, unitRate: '100.0000', amount: '1000.00' }),
    ]);
    expect(print?.order.totals?.subtotal).toBe('1000.00');
    expect(print?.vendor.name).toBe(`PO vendor ${f.tag}`);
    expect(print?.company.legalName).toBeTruthy();
    expect(print?.cancelledAt).toBeNull();
    // Not cancelled: no cancelled version. Another company's worker, a draft: nothing.
    expect(await readPrint(renderWorker([1]), po.id, 2)).toBeUndefined();
    expect(await readPrint(renderWorker([2]), po.id, 1)).toBeUndefined();
    const draftOrder = await run<Ref>(manager, createPurchaseOrder, draft());
    expect(await readPrint(renderWorker([1]), draftOrder.id, 1)).toBeUndefined();
    // Cancelled after approval: both versions print, the order as approved and marked cancelled.
    await run(manager, cancelPurchaseOrder, { purchaseOrderId: po.id, reason: 'Twice' });
    expect((await readPrint(renderWorker([1]), po.id, 1))?.order.state).toBe('cancelled');
    const cancelled = await readPrint(renderWorker([1]), po.id, 2);
    expect(cancelled?.order.state).toBe('cancelled');
    const [stored] = await asMigrator(
      (m) => m<{ at: Date }[]>`
        select state_changed_at as at from purchase_orders where id = ${po.id}`,
    );
    expect(new Date(cancelled?.cancelledAt ?? '')).toEqual(stored?.at);
  });

  it('gives the worker whom to mail an order sent by email, and no rate', async () => {
    const po = await sentVia('email');
    const mail = await readMailTo(renderWorker([1]), po.id);
    expect(mail).toEqual({
      poNo: po.poNo,
      companyName: expect.any(String) as unknown,
      to: { name: 'Sales desk', email: 'sales@example.com' },
      senderName: expect.any(String) as unknown,
      replyTo: buyer.email,
    });
    // Another company's worker, an order sent by hand, an order cancelled since: nothing to mail.
    expect(await readMailTo(renderWorker([2]), po.id)).toBeUndefined();
    expect(await readMailTo(renderWorker([1]), (await sentVia('by_hand')).id)).toBeUndefined();
    const cancelled = await sentVia('email');
    await run(manager, cancelPurchaseOrder, { purchaseOrderId: cancelled.id, reason: 'Twice' });
    expect(await readMailTo(renderWorker([1]), cancelled.id)).toBeUndefined();
  });

  it('is the platform’s only: no person reads through either definer, an Executive included', async () => {
    const po = await sentVia('email');
    for (const who of [executive, manager, principalFor('agent:chief', [1])]) {
      await expect(readPrint(who, po.id, 1)).rejects.toMatchObject({ code: 'forbidden' });
      await expect(readMailTo(who, po.id)).rejects.toMatchObject({ code: 'forbidden' });
      for (const call of [
        sql`select app.purchase_order_for_print(${po.id}::uuid, 1)`,
        sql`select app.purchase_order_mail_to(${po.id}::uuid, ${contact}::uuid, ${buyer.id}::uuid)`,
      ]) {
        await expect(asPrincipal(who, ({ tx }) => tx.execute(call))).rejects.toMatchObject({
          cause: { code: '42501' },
        });
      }
    }
  });

  it('procurement.po.pdf.request: the current version’s file, asked for until it is stored', async () => {
    const po = await approved();
    const fileId = purchaseOrderPdfFileId(po.id, 1);
    const first = await askPdf(manager, po.id);
    expect(first.answer).toEqual({ purchaseOrderId: po.id, entityId: 1, fileId, ready: false });
    expect(first.emitted).toEqual([
      expect.objectContaining({
        type: 'print.document.requested',
        aggregateId: po.id,
        payload: { documentType: 'purchase_order', documentId: po.id, version: 1, v: 1 },
      }),
    ]);
    // Once the worker stored it, the file is answered and nothing more is asked.
    await asMigrator(
      (m) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                  sha256, status, created_by)
               values (${fileId}, 1, 'purchase_order_pdf', 'local', ${`1/purchase_order_pdf/${fileId}.pdf`},
                       ${`${po.poNo.replaceAll('/', '-')}.pdf`}, 'application/pdf', 10,
                       ${'0'.repeat(64)}, 'ready', ${SYSTEM_WORKERS_PRINCIPAL_ID})`,
    );
    const again = await askPdf(manager, po.id);
    expect(again.answer).toMatchObject({ fileId, ready: true });
    expect(again.emitted).toEqual([]);
    // Cancelled: the cancelled version, which is not stored yet.
    await run(manager, cancelPurchaseOrder, { purchaseOrderId: po.id, reason: 'Twice' });
    expect((await askPdf(manager, po.id)).answer).toMatchObject({
      fileId: purchaseOrderPdfFileId(po.id, 2),
      ready: false,
    });
  });

  it('procurement.po.pdf.request: refused without rates, in another company and for a draft', async () => {
    const po = await approved();
    for (const role of ['general_manager', 'store_manager'] as const) {
      await expect(askPdf(principalFor(role, [1]), po.id)).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    await expect(askPdf(principalFor('inventory_manager', [2]), po.id)).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'purchase_order_missing' },
    });
    const draftOrder = await run<Ref>(manager, createPurchaseOrder, draft());
    await expect(askPdf(manager, draftOrder.id)).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'purchase_order_missing' },
    });
    // The person's read of the stored file follows procurement.rate.read too.
    for (const role of ['general_manager', 'store_manager'] as const) {
      await expect(
        asPrincipal(principalFor(role, [1]), (context) =>
          getPurchaseOrderPdf(context, { purchaseOrderId: po.id }),
        ),
      ).rejects.toMatchObject({ code: 'not_found' });
    }
  });

  it('tells the sender once when the email did not go', async () => {
    const po = await sentVia('email');
    for (let i = 0; i < 2; i += 1) {
      await asPrincipal(renderWorker([1]), (context) =>
        runCommand(
          notifyEvent,
          { context, audit, outbox },
          {
            event: 'procurement.po.sent',
            entityId: 1,
            eventId: newId(),
            purchaseOrderId: po.id,
            sentBy: buyer.id,
          },
        ),
      );
    }
    const told = await asMigrator(
      (m) => m<{ user_id: string; type: string; subject_type: string }[]>`
        select user_id, type, subject_type from notifications where subject_id = ${po.id}`,
    );
    expect(told).toEqual([
      { user_id: buyer.id, type: 'po_mail_not_sent', subject_type: 'purchase_order' },
    ]);
  });
});

describe('the order and receipt reads', () => {
  it('give the General Manager and the Store Manager the order without a rate, and a rate reader its totals', async () => {
    const po = await run<Ref>(
      manager,
      createPurchaseOrder,
      draft({ lines: [{ itemId: f.cable, qty: '10', rate: '100' }] }),
    );
    for (const role of ['general_manager', 'store_manager'] as const) {
      const order = await asPrincipal(principalFor(role, [1]), (context) =>
        getPurchaseOrder(context, { purchaseOrderId: po.id }),
      );
      expect(order.poNo).toBe(po.poNo);
      expect(withoutIds(order)).not.toMatch(/unitRate|amount|totals|1000|100\.0000/);
    }
    const rated = await asPrincipal(manager, (context) =>
      getPurchaseOrder(context, { purchaseOrderId: po.id }),
    );
    // 10 × ₹100 within Rajasthan at 18 %: ₹1,000 + ₹90 + ₹90.
    expect(rated).toMatchObject({
      lines: [{ unitRate: '100.0000', amount: '1000.00' }],
      totals: { subtotal: '1000.00', cgst: '90.00', sgst: '90.00', grandTotal: '1180.00' },
    });
    await expect(
      asPrincipal(principalFor('inventory_manager', [2]), (context) =>
        getPurchaseOrder(context, { purchaseOrderId: po.id }),
      ),
    ).rejects.toMatchObject({ code: 'not_found' });
    await expect(
      asPrincipal(principalFor('tele_caller_cc', [1]), (context) =>
        getPurchaseOrder(context, { purchaseOrderId: po.id }),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('tell a rate reader what keeps them from approving a draft, as the approval would, and no other reader', async () => {
    const holdsOf = async (principal: Principal, purchaseOrderId: string) => {
      const order = await asPrincipal(principal, (context) =>
        getPurchaseOrder(context, { purchaseOrderId }),
      );
      return 'approvalHolds' in order ? order.approvalHolds : undefined;
    };
    const small = await run<Ref>(manager, createPurchaseOrder, draft());
    expect(await holdsOf(manager, small.id)).toEqual(['po_self_approval']);
    expect(await holdsOf(checker, small.id)).toEqual([]);
    // ₹1,69,491.53 with 18 % GST rounds to ₹2,00,000: at the limit.
    const large = await run<Ref>(
      manager,
      createPurchaseOrder,
      draft({ lines: [{ itemId: f.cable, qty: '1', rate: '169491.53' }] }),
    );
    expect(await holdsOf(manager, large.id)).toEqual(['po_self_approval', 'po_approval_limit']);
    expect(await holdsOf(checker, large.id)).toEqual(['po_approval_limit']);
    expect(await holdsOf(executive, large.id)).toEqual([]);
    const unpriced = await run<Ref>(
      manager,
      createPurchaseOrder,
      draft({ lines: [{ itemId: f.cable, qty: '1' }] }),
    );
    expect(await holdsOf(executive, unpriced.id)).toEqual(['po_lines_incomplete']);
    // Whether a total is above a limit says something of the rates, so no one else is told.
    for (const role of ['general_manager', 'store_manager'] as const) {
      expect(await holdsOf(principalFor(role, [1]), large.id)).toBeUndefined();
    }
    await run(executive, approvePurchaseOrder, await orderSeen(checker, large.id));
    expect(await holdsOf(manager, large.id)).toEqual([]);
  });

  it('list a company’s orders by state with its reorder drafts on top, and its receipts', async () => {
    const page = await asPrincipal(principalFor('general_manager', [3]), (context) =>
      listPurchaseOrders(context, { entityId: 3, state: 'draft' }),
    );
    expect(page.reorderAlerts.length).toBeGreaterThan(0);
    expect(page.reorderAlerts.every((o) => o.source === 'reorder')).toBe(true);
    expect(page.counts.draft).toBeGreaterThanOrEqual(page.items.length);
    expect(JSON.stringify(page)).not.toMatch(/rate|amount/i);
    const receipts = await asPrincipal(principalFor('store_manager', [1]), (context) =>
      listGoodsReceipts(context, { entityId: 1 }),
    );
    expect(JSON.stringify(receipts)).not.toMatch(/rate|amount/i);
    await expect(
      asPrincipal(principalFor('store_manager', [1]), (context) =>
        listPurchaseOrders(context, { entityId: 2, state: 'draft' }),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('page orders and receipts made in the same microsecond across a page boundary, each once', async () => {
    // Five closed orders, and five receipts of the first, at one instant with microseconds a
    // millisecond cannot hold and later than any other, read two at a time, so pages end inside
    // each group. Removed at the end, so no other list meets them.
    const at = '2098-03-04T05:06:07.123456Z';
    const orders = Array.from({ length: 5 }, () => newId());
    const receipts = Array.from({ length: 5 }, () => newId());
    const [first] = orders;
    await asMigrator((m) =>
      m.begin(async (tx) => {
        for (const [i, id] of orders.entries()) {
          await tx`insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id,
                     state, drafted_by, approved_by, approved_at, place_of_supply_state_code,
                     created_by, created_at)
                   values (${id}, 1, ${`PO-MICRO-${f.tag}-${i}`}, ${vendor}, ${f.hub}, 'closed',
                           ${manager.id}, ${checker.id}, ${at}::timestamptz, '08', ${manager.id},
                           ${at}::timestamptz)`;
        }
        for (const [i, id] of receipts.entries()) {
          await tx`insert into goods_receipts (id, entity_id, grn_no, po_id, warehouse_id, received_at,
                     received_by, created_by)
                   values (${id}, 1, ${`GRN-MICRO-${f.tag}-${i}`}, ${first ?? ''}, ${f.hub},
                           ${at}::timestamptz, ${manager.id}, ${manager.id})`;
        }
      }),
    );
    try {
      /** The group's rows as the pages show them, in the order shown. */
      const pages = async (
        group: string[],
        read: (cursor: string | undefined) => Promise<{ ids: string[]; next: string | null }>,
      ) => {
        const seen: string[] = [];
        let cursor: string | undefined;
        for (let page = 0; page < 6; page++) {
          const { ids, next } = await read(cursor);
          seen.push(...ids.filter((id) => group.includes(id)));
          if (next === null || seen.length >= group.length) break;
          cursor = next;
        }
        return seen;
      };
      const seenOrders = await pages(orders, async (cursor) => {
        const page = await asPrincipal(manager, (context) =>
          listPurchaseOrders(context, { entityId: 1, state: 'closed', limit: 2, cursor }),
        );
        return { ids: page.items.map((o) => o.id), next: page.nextCursor };
      });
      const seenReceipts = await pages(receipts, async (cursor) => {
        const page = await asPrincipal(manager, (context) =>
          listGoodsReceipts(context, { entityId: 1, purchaseOrderId: first, limit: 2, cursor }),
        );
        return { ids: page.items.map((r) => r.id), next: page.nextCursor };
      });
      // One check, so a failure shows both lists.
      expect({ orders: [...seenOrders].sort(), receipts: [...seenReceipts].sort() }).toEqual({
        orders: [...orders].sort(),
        receipts: [...receipts].sort(),
      });
    } finally {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`delete from goods_receipts where id = any(${receipts}::uuid[])`;
          await tx`delete from purchase_orders where id = any(${orders}::uuid[])`;
        }),
      );
    }
  });

  it('call an open order overdue a week after its expected date, in India', () => {
    const now = new Date('2026-11-27T20:00:00.000Z'); // 28-11-2026 01:30 in India
    expect(purchaseOrderOverdue('sent', '2026-11-20', now)).toBe(true);
    expect(purchaseOrderOverdue('sent', '2026-11-21', now)).toBe(false);
    expect(purchaseOrderOverdue('received', '2026-01-01', now)).toBe(false);
    expect(purchaseOrderOverdue('draft', '2026-01-01', now)).toBe(false);
    expect(purchaseOrderOverdue('sent', null, now)).toBe(false);
  });
});

describe('what the forms of an order’s mail and of a reorder level showed (AGENTS.md §5)', () => {
  it('a person the vendor’s list no longer has is said to be gone, not without an address', async () => {
    const po = await run<Ref>(manager, createPurchaseOrder, draft());
    await run(checker, approvePurchaseOrder, await orderSeen(checker, po.id));
    const send = (vendorContactId: string) =>
      run(manager, sendPurchaseOrder, { purchaseOrderId: po.id, via: 'email', vendorContactId });
    await expect(send(newId())).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'purchase_order_contact_gone' },
    });
    const silent = newId();
    await asMigrator(
      (m) => m`insert into vendor_contacts (id, vendor_id, name, position, created_by)
                 values (${silent}, ${vendor}, 'Has no address', 9, ${manager.id})`,
    );
    await expect(send(silent)).rejects.toMatchObject({
      code: 'validation_failed',
      details: { reason: 'purchase_order_contact_email_missing' },
    });
    await expect(send(contact)).resolves.toMatchObject({ state: 'sent' });
  });

  it('a reorder level a colleague set is not replaced unread', async () => {
    const key = { entityId: 1, itemId: f.cable, warehouseId: f.hub };
    const { reorderRules: r } = schema;
    const rule = (reorderLevel: string, reorderQty: string) => ({
      by: checker,
      command: setReorderRule,
      input: { ...key, reorderLevel, reorderQty },
    });
    const { seen, told, answer } = await expectHeldToPage({
      reader: manager,
      page: async (ctx) => {
        const [row] = await ctx.tx
          .select({ reorderLevel: r.reorderLevel, reorderQty: r.reorderQty })
          .from(r)
          .where(and(eq(r.itemId, f.cable), eq(r.warehouseId, f.hub), eq(r.entityId, 1)));
        return row ?? { reorderLevel: null, reorderQty: null };
      },
      first: rule('50', '200'),
      second: rule('60', '200'),
      press: (shown) =>
        executeCommand(manager, {}, setReorderRule, {
          ...key,
          reorderLevel: '20',
          reorderQty: '100',
          seen: shown,
        }),
      record: () => asMigrator((m) => m`select * from reorder_rules where item_id = ${f.cable}`),
    });
    expect(seen).toEqual({ reorderLevel: null, reorderQty: null });
    expect(told).toMatchObject({
      now: { reorderLevel: '50.000', reorderQty: '200.000' },
      by: { kind: 'person' },
    });
    expect(answer.reorderLevel).toBe('20.000');
    await run(manager, removeReorderRule, { ruleId: answer.id });
  });
});
