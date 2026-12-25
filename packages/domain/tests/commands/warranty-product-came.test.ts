import { newId, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { memoryAuditSink } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { raiseWarrantyClaim, settleWarrantyClaim } from '../../src/commands/inventory/warranty';
import { adjustStock } from '../../src/commands/inventory/stock';
import { pickDispatch } from '../../src/commands/inventory/dispatch';
import { cancelReturn, createReturn, sendReturn } from '../../src/commands/inventory/returns';
import { reverseGoodsReceipt } from '../../src/commands/procurement/receipts';
import { memoryOutboxSink } from '../../src/outbox/sink';
import { listClaimWork } from '../../src/queries/inventory/claim-work';
import { getWarrantyClaim } from '../../src/queries/inventory/warranty';
import { heldCommand, meets } from '../held-command';
import { reservationFixture } from '../stock/reservation-fixture';
import {
  completeDispatch,
  confirmedOrder,
  dispatchLinesOf,
  draftDispatch,
  freshItem,
  gain,
  receivedOrder,
  run,
  serialOf,
  type ReturnsWorld,
} from '../stock/returns-fixture';
import { stockFixture } from '../stock/stock-fixture';
import { returnSeen } from '../fixtures/seen';

afterAll(closeDb);

/**
 * A claim settled by the product the vendor sent (vs-returns): its number, received from that
 * vendor by a goods receipt after the claim was sent, and not the answer to another claim; and a
 * claim started on a chosen product, whose warranty is judged in the same step.
 */

const E = 1;
const OTHER = 2;
let exec: Principal;
let w: ReturnsWorld;
let theirs: ReturnsWorld;
let pump: string;
let otherVendor: string;
let seq = 0;

interface Claim {
  id: string;
  entityId: number;
  claimNo: string;
  state: string;
}

interface Came {
  no: string;
  receiptId: string;
  lineId: string;
}

const next = (kind: string) => `${kind}-${w.f.tag}-${String((seq += 1))}`;

async function newVendor(name: string): Promise<string> {
  const id = newId();
  await asMigrator(
    (m) => m`insert into vendors (id, name, state_code, created_by)
      values (${id}, ${`${name} ${newId().slice(-8)}`}, '08', ${exec.id})`,
  );
  return id;
}

async function worldIn(e: number, s: ReturnsWorld['s']): Promise<ReturnsWorld> {
  const manager = await createTestPrincipal('inventory_manager', [e]);
  const lc = await createTestPrincipal('tele_caller_lc', [e]);
  const f = await reservationFixture(e, lc.id, `30218${String(e)}`);
  return {
    E: e,
    s,
    f,
    quarantine: '',
    surplus: '',
    manager,
    lc,
    exec,
    checker: await createTestPrincipal('inventory_manager', [e]),
    vendor: await newVendor('Came vendor'),
  };
}

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  const s = await stockFixture(exec.id);
  w = await worldIn(E, s);
  theirs = await worldIn(OTHER, s);
  pump = await freshItem(w, true);
  otherVendor = await newVendor('Other vendor');
});

/** A claim that was sent to its vendor this many days ago. */
async function sent(days = 5, at: ReturnsWorld = w, vendor = at.vendor): Promise<string> {
  const id = newId();
  const [failed, given] = [newId(), newId()];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into serials (id, entity_id, item_id, serial_no, state, account_id, warranty_until, created_by)
        values (${failed}, ${at.E}, ${pump}, ${next('CF')}, 'with_supplier', null, '2099-01-31', ${exec.id}),
               (${given}, ${at.E}, ${pump}, ${next('CG')}, 'with_customer', ${at.f.account}, '2099-01-31', ${exec.id})`;
      await tx`insert into warranty_claims (id, entity_id, claim_no, account_id, item_id, serial_id, reported_fault,
                 state, replacement_serial_id, vendor_id, supplier_rma_ref, created_at, state_changed_at, created_by)
        values (${id}, ${at.E}, ${next('CC')}, ${at.f.account}, ${pump}, ${failed}, 'No water flow',
                'rma_raised', ${given}, ${vendor}, 'RMA-90', now() - make_interval(days => ${days + 2}),
                now() - make_interval(days => ${days}), ${exec.id})`;
    }),
  );
  return id;
}

/** A pump received now from the vendor given, by its number. */
async function came(vendor = w.vendor, at: ReturnsWorld = w): Promise<Came> {
  const no = next('CN');
  const { receiptId, receiptLines } = await receivedOrder({ ...at, vendor }, [
    { itemId: pump, qty: '1', rate: '9000.00', serialNos: [no] },
  ]);
  return { no, receiptId, lineId: receiptLines[pump] ?? '' };
}

const settle = (claimId: string, supplierSerialNo: string, who = w.manager, entityId = E) =>
  run<Claim>(who, settleWarrantyClaim, {
    entityId,
    claimId,
    settlement: 'replacement',
    supplierSerialNo,
  });

const stateOf = async (claimId: string) => {
  const [row] = await asMigrator(
    (m) => m<{ state: string; settlement: string | null; serial: string | null }[]>`
      select c.state, c.settlement, s.serial_no as serial
        from warranty_claims c left join serials s on s.id = c.supplier_serial_id
       where c.id = ${claimId}`,
  );
  return row;
};
const UNTOUCHED = { state: 'rma_raised', settlement: null, serial: null };

describe('inventory.warranty.settle by the product that came', () => {
  it('ends the claim with what came, audited and announced, and posts nothing to stock', async () => {
    const claimId = await sent();
    const { no } = await came();
    const moved = () =>
      asMigrator(
        (m) => m<{ moves: number; onHand: string }[]>`
          select (select count(*)::int from stock_movements where item_id = ${pump}) as moves,
                 (select sum(qty_on_hand)::text from stock_balances where item_id = ${pump}) as "onHand"`,
      );
    const before = await moved();
    const recorded = memoryAuditSink();
    const events = memoryOutboxSink();
    const out = await asPrincipal(w.manager, (context) =>
      runCommand(
        settleWarrantyClaim,
        { context, audit: recorded, outbox: events },
        // Typed with other capitals and a space around it.
        {
          entityId: E,
          claimId,
          settlement: 'replacement',
          supplierSerialNo: ` ${no.toLowerCase()} `,
        },
      ),
    );
    expect(out).toMatchObject({ id: claimId, state: 'closed' });
    expect(await stateOf(claimId)).toEqual({
      state: 'closed',
      settlement: 'replacement',
      serial: no,
    });
    expect(recorded.records).toHaveLength(1);
    expect(recorded.records[0]).toMatchObject({
      command: 'inventory.warranty.settle',
      before: { claimState: 'rma_raised' },
      after: { claimState: 'closed', settlement: 'replacement', serialNo: no },
    });
    expect(events.records.map((e) => [e.type, e.payload])).toEqual([
      ['inventory.warranty.closed', { v: 1, settlement: 'replacement' }],
    ]);
    expect(await moved()).toEqual(before);
    // Its restricted costs hold no credit: what came is in the stock at the receipt's cost.
    const costs = await asMigrator(
      (m) => m`select 1 from warranty_claim_costs
                where claim_id = ${claimId} and supplier_credit_amount is not null`,
    );
    expect(costs).toHaveLength(0);
    const claim = await asPrincipal(w.manager, (ctx) =>
      getWarrantyClaim(ctx, { entityId: E, claimId }),
    );
    expect(claim).toMatchObject({ settlement: 'replacement', supplierSerial: { serialNo: no } });
    // Finished names it, the last ended first.
    const { items } = await asPrincipal(w.manager, (ctx) =>
      listClaimWork(ctx, { entityId: E, view: 'finished', limit: 1 }),
    );
    expect(items[0]).toMatchObject({
      id: claimId,
      settlement: 'replacement',
      supplierSerialNo: no,
      waitsFor: null,
    });
    // Ended, it takes no second answer.
    const again = await came();
    await expect(settle(claimId, again.no)).rejects.toMatchObject({
      details: { reason: 'warranty_claim_transition_not_allowed' },
    });
  });

  it('is refused to every other role, to another company, and for its claim', async () => {
    const claimId = await sent();
    const { no } = await came();
    for (const roleKey of [
      'general_manager',
      'store_manager',
      'accounts',
      'project_manager',
      'tele_caller_lc',
      'agent:chief',
    ] as const) {
      await expect(settle(claimId, no, principalFor(roleKey, [E])), roleKey).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    await expect(settle(claimId, no, theirs.manager, OTHER)).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'warranty_claim_missing' },
    });
    await expect(settle(claimId, no, theirs.manager)).rejects.toMatchObject({ code: 'forbidden' });
    expect(await stateOf(claimId)).toEqual(UNTOUCHED);
    // The Executive, who holds the grant, may.
    expect((await settle(claimId, no, exec)).state).toBe('closed');
  });

  it('refuses a number that is not this product’s in this company', async () => {
    const claimId = await sent();
    await expect(settle(claimId, 'NO-SUCH-NUMBER')).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'warranty_supplier_serial_unknown' },
    });
    // The same vendor's product, received by the other company.
    const elsewhere = await came(w.vendor, theirs);
    await expect(settle(claimId, elsewhere.no)).rejects.toMatchObject({
      details: { reason: 'warranty_supplier_serial_unknown' },
    });
    // Another product of the same receipt's vendor.
    const other = await freshItem(w, true);
    const no = next('CO');
    await receivedOrder(w, [{ itemId: other, qty: '1', rate: '100.00', serialNos: [no] }]);
    await expect(settle(claimId, no)).rejects.toMatchObject({
      details: { reason: 'warranty_supplier_serial_unknown' },
    });
    expect(await stateOf(claimId)).toEqual(UNTOUCHED);
  });

  it('refuses one from another vendor, one with no receipt, and one that came before it was sent', async () => {
    const claimId = await sent();
    const notReceived = { details: { reason: 'warranty_supplier_serial_not_received' } };
    const fromOther = await came(otherVendor);
    await expect(settle(claimId, fromOther.no)).rejects.toMatchObject(notReceived);
    const found = next('CG');
    await gain(w, w.s.binA, pump, '1', '9000.00', [found]);
    await expect(settle(claimId, found)).rejects.toMatchObject(notReceived);
    const early = await came();
    await asMigrator(
      (m) =>
        m`update goods_receipts set received_at = now() - interval '6 days' where id = ${early.receiptId}`,
    );
    await expect(settle(claimId, early.no)).rejects.toMatchObject(notReceived);
    // A receipt taken back is no receipt.
    const back = await came();
    await run(w.manager, reverseGoodsReceipt, { receiptId: back.receiptId, reason: 'Wrong count' });
    await expect(settle(claimId, back.no)).rejects.toMatchObject(notReceived);
    expect(await stateOf(claimId)).toEqual(UNTOUCHED);
  });

  it('refuses the same rules to a direct write under the policies', async () => {
    const claimId = await sent();
    for (const { no } of [
      await came(otherVendor),
      // What the same vendor sent to another company.
      await came(w.vendor, theirs),
    ]) {
      const { id } = await serialOf(pump, no);
      await expect(
        asPrincipal(w.manager, ({ tx }) =>
          tx.execute(sql`update warranty_claims
                            set state = 'closed', settlement = 'replacement', supplier_serial_id = ${id}
                          where id = ${claimId}`),
        ),
      ).rejects.toMatchObject({
        cause: { constraint_name: 'warranty_supplier_serial_not_received' },
      });
    }
  });

  it('takes one product for one claim, asked twice at once as well', async () => {
    const [first, second] = [await sent(), await sent()];
    const { no } = await came();
    await settle(first, no);
    await expect(settle(second, no)).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'warranty_supplier_serial_used' },
    });
    const [third, fourth] = [await sent(), await sent()];
    const one = await came();
    const answers = await Promise.allSettled([settle(third, one.no), settle(fourth, one.no)]);
    expect(answers.map((a) => a.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(answers.find((a) => a.status === 'rejected')).toMatchObject({
      reason: { details: { reason: 'warranty_supplier_serial_used' } },
    });
    expect([await stateOf(third), await stateOf(fourth)].map((c) => c?.state).sort()).toEqual([
      'closed',
      'rma_raised',
    ]);
    // The same claim twice at once, by the product and by a second one.
    const fifth = await sent();
    const [a, b] = [await came(), await came()];
    const twice = await Promise.allSettled([settle(fifth, a.no), settle(fifth, b.no)]);
    expect(twice.map((x) => x.status).sort()).toEqual(['fulfilled', 'rejected']);
  });

  it('keeps the receipt a claim ended with from being taken back', async () => {
    const claimId = await sent();
    const { no, receiptId } = await came();
    await settle(claimId, no);
    await expect(
      run(w.manager, reverseGoodsReceipt, { receiptId, reason: 'Entered twice' }),
    ).rejects.toMatchObject({ details: { reason: 'goods_receipt_moved_on' } });
    expect((await stateOf(claimId))?.state).toBe('closed');
  });
});

describe('a product that is no longer ours, or not free', () => {
  // What goes back to a vendor leaves from a quarantine bin.
  beforeAll(async () => {
    await asMigrator(
      (m) => m`insert into bins (id, warehouse_id, code, kind, created_by)
        values (${newId()}, ${w.s.hub}, ${`Q-${w.f.tag}`}, 'quarantine', ${exec.id})`,
    );
  });
  const notFree = {
    code: 'validation_failed',
    details: { reason: 'warranty_supplier_serial_not_free' },
  };
  const lossOf = (no: string) => ({
    entityId: E,
    itemId: pump,
    binId: w.s.binA,
    adjustment: 'damage',
    note: 'Fell from the rack',
    serialNos: [no],
  });
  const draftOf = (one: Came) => ({
    entityId: E,
    kind: 'supplier',
    goodsReceiptId: one.receiptId,
    reason: 'Dead on arrival',
    lines: [{ sourceLineId: one.lineId, serialNos: [one.no] }],
  });
  const writeOff = (no: string) => run(w.manager, adjustStock, lossOf(no));
  const backToVendor = async (one: Came) =>
    (await run<{ returnId: string }>(w.manager, createReturn, draftOf(one))).returnId;
  const refused = async (claimId: string, no: string) => {
    await expect(settle(claimId, no)).rejects.toMatchObject(notFree);
    expect(await stateOf(claimId)).toEqual(UNTOUCHED);
  };

  it('ends no claim once it is written off', async () => {
    const claimId = await sent();
    const { no } = await came();
    await writeOff(no);
    expect((await serialOf(pump, no)).state).toBe('scrapped');
    await refused(claimId, no);
  });

  it('ends no claim while it is on a draft return, nor once it went back to the vendor', async () => {
    const claimId = await sent();
    const one = await came();
    const returnId = await backToVendor(one);
    await refused(claimId, one.no);
    await run(w.manager, sendReturn, await returnSeen(w.manager, E, returnId));
    expect((await serialOf(pump, one.no)).state).toBe('with_supplier');
    await refused(claimId, one.no);
    // A return given up leaves the product free, and it ends the claim.
    const kept = await came();
    await run(w.manager, cancelReturn, {
      entityId: E,
      returnId: await backToVendor(kept),
      kind: 'supplier',
      reason: 'It works after all',
    });
    expect((await settle(claimId, kept.no)).state).toBe('closed');
  });

  it('ends no claim while it is picked for a dispatch, nor once a customer has it', async () => {
    const claimId = await sent();
    const { no } = await came();
    const { orderId } = await confirmedOrder(w, [{ itemId: pump, qty: '1', total: '1000.00' }]);
    const dispatchId = await draftDispatch(w, orderId);
    const [line] = await dispatchLinesOf(dispatchId);
    await run(w.manager, pickDispatch, {
      entityId: E,
      dispatchId,
      lineId: line?.id,
      serialNos: [no],
    });
    await refused(claimId, no);
    await completeDispatch(w, dispatchId);
    expect((await serialOf(pump, no)).state).toBe('with_customer');
    await refused(claimId, no);
  });

  it('ends no claim as leftover stock that is held for a dispatch', async () => {
    const claimId = await sent();
    const { no } = await came();
    const { orderId } = await confirmedOrder(w, [{ itemId: pump, qty: '1', total: '1000.00' }]);
    const [line] = await dispatchLinesOf(await draftDispatch(w, orderId));
    const { id: serialId } = await serialOf(pump, no);
    const lot = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into surplus_pool (id, entity_id, item_id, serial_id, warehouse_id, bin_id, qty,
                                         source_kind, state, dispatch_line_id, created_by)
        values (${lot}, ${E}, ${pump}, ${serialId}, ${w.s.hub}, ${w.s.binA}, 1, 'count', 'held',
                ${line?.id ?? ''}, ${exec.id})`,
    );
    await refused(claimId, no);
    await asMigrator((m) => m`delete from surplus_pool where id = ${lot}`);
    expect((await settle(claimId, no)).state).toBe('closed');
  });

  it('is judged at the write itself, not only by the command', async () => {
    const claimId = await sent();
    const { no } = await came();
    const { id } = await serialOf(pump, no);
    await writeOff(no);
    await expect(
      asPrincipal(w.manager, ({ tx }) =>
        tx.execute(sql`update warranty_claims
                          set state = 'closed', settlement = 'replacement', supplier_serial_id = ${id}
                        where id = ${claimId}`),
      ),
    ).rejects.toMatchObject({ cause: { constraint_name: 'warranty_supplier_serial_not_free' } });
  });

  it('is judged as it stands when it is written off, or sent back, in the same moment', async () => {
    for (let i = 0; i < 6; i += 1) {
      const claimId = await sent();
      const one = await came();
      const returnId = i % 2 === 0 ? undefined : await backToVendor(one);
      const seen = returnId === undefined ? undefined : await returnSeen(w.manager, E, returnId);
      const [ended, gone] = await Promise.allSettled([
        settle(claimId, one.no),
        seen === undefined ? writeOff(one.no) : run(w.manager, sendReturn, seen),
      ]);
      expect(gone).toMatchObject({ status: 'fulfilled' });
      if (returnId !== undefined) expect(ended.status).toBe('rejected');
      if (ended.status === 'rejected') {
        expect(ended.reason).toMatchObject(notFree);
        expect(await stateOf(claimId)).toEqual(UNTOUCHED);
      }
    }
  });

  const claimEnds = (claimId: string, no: string) =>
    heldCommand<Claim>(w.manager, settleWarrantyClaim, {
      entityId: E,
      claimId,
      settlement: 'replacement',
      supplierSerialNo: no,
    });

  it('waits for the write-off that came first, and ends no claim with what it took', async () => {
    const claimId = await sent();
    const { no } = await came();
    const lost = await heldCommand(w.manager, adjustStock, lossOf(no));
    expect(await meets(lost, () => settle(claimId, no))).toMatchObject({
      waited: true,
      refused: 'warranty_supplier_serial_not_free',
    });
    expect(await stateOf(claimId)).toEqual(UNTOUCHED);
  });

  it('waits for the draft return that came first, and ends no claim with what is on it', async () => {
    const claimId = await sent();
    const one = await came();
    const draft = await heldCommand(w.manager, createReturn, draftOf(one));
    expect(await meets(draft, () => settle(claimId, one.no))).toMatchObject({
      waited: true,
      refused: 'warranty_supplier_serial_not_free',
    });
    expect(await stateOf(claimId)).toEqual(UNTOUCHED);
  });

  it('lets a return be drafted, or a write-off made, once the claim that came first has ended', async () => {
    for (const next of [
      (one: Came) => run(w.manager, createReturn, draftOf(one)),
      (one: Came) => run(w.manager, adjustStock, lossOf(one.no)),
    ]) {
      const claimId = await sent();
      const one = await came();
      const met = await meets(await claimEnds(claimId, one.no), () => next(one));
      expect(met).toMatchObject({ waited: true, refused: undefined });
      expect((await stateOf(claimId))?.state).toBe('closed');
    }
  });
});

describe('inventory.warranty.raise on a chosen product', () => {
  async function delivered(until: string | null): Promise<string> {
    const id = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into serials (id, entity_id, item_id, serial_no, state, account_id, site_id, warranty_until, created_by)
        values (${id}, ${E}, ${pump}, ${next('CD')}, 'with_customer', ${w.f.account}, ${w.f.site}, ${until}, ${exec.id})`,
    );
    return id;
  }
  const raise = (serialId: string, now?: Date, entityId = E, who = w.manager) => {
    const recorded = memoryAuditSink();
    const events = memoryOutboxSink();
    return asPrincipal(who, (context) =>
      runCommand(
        raiseWarrantyClaim,
        { context, audit: recorded, outbox: events, ...(now ? { now } : {}) },
        { entityId, serialId, reportedFault: 'The motor hums' },
      ),
    ).then((out) => ({ out: out, recorded: recorded.records, events: events.records }));
  };
  const claimsOn = (serialId: string) =>
    asMigrator((m) => m`select 1 from warranty_claims where serial_id = ${serialId}`);

  it('starts the claim with its product found and in warranty, in one step', async () => {
    const serialId = await delivered('2099-01-31');
    const { out, recorded, events } = await raise(serialId);
    expect(out.state).toBe('serial_identified');
    expect(recorded.map((r) => [r.before, r.after])).toMatchObject([
      [null, { claimNo: out.claimNo, claimState: 'raised', serialId }],
      [{ claimState: 'raised' }, { claimState: 'serial_identified', serialId }],
    ]);
    expect(events.map((e) => e.type)).toEqual([
      'inventory.warranty.raised',
      'inventory.warranty.serial_identified',
    ]);
    const claim = await asPrincipal(w.manager, (ctx) =>
      getWarrantyClaim(ctx, { entityId: E, claimId: out.id }),
    );
    expect(claim).toMatchObject({
      state: 'serial_identified',
      serial: { id: serialId },
      item: { id: pump },
      site: { id: w.f.site },
    });
  });

  it('judges the last day in India, and leaves nothing behind when it is refused', async () => {
    const serialId = await delivered('2027-03-10');
    // 00:30 IST on 11 March.
    await expect(raise(serialId, new Date('2027-03-10T19:00:00Z'))).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'warranty_expired', warrantyUntil: '2027-03-10' },
    });
    expect(await claimsOn(serialId)).toHaveLength(0);
    // 23:30 IST on 10 March.
    expect((await raise(serialId, new Date('2027-03-10T18:00:00Z'))).out.state).toBe(
      'serial_identified',
    );
    const undated = await delivered(null);
    await expect(raise(undated)).rejects.toMatchObject({
      details: { reason: 'warranty_expired', warrantyUntil: null },
    });
    expect(await claimsOn(undated)).toHaveLength(0);
  });

  it('starts one claim on a product asked twice at once, and none for another company', async () => {
    const serialId = await delivered('2099-01-31');
    const twice = await Promise.allSettled([raise(serialId), raise(serialId)]);
    expect(twice.map((x) => x.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(twice.find((x) => x.status === 'rejected')).toMatchObject({
      reason: { details: { reason: 'warranty_claim_open' } },
    });
    const own = await delivered('2099-01-31');
    await expect(raise(own, undefined, OTHER, theirs.manager)).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'warranty_serial_unknown' },
    });
    for (const roleKey of ['general_manager', 'store_manager', 'accounts'] as const) {
      await expect(
        raise(own, undefined, E, principalFor(roleKey, [E])),
        roleKey,
      ).rejects.toMatchObject({ code: 'forbidden' });
    }
  });
});
