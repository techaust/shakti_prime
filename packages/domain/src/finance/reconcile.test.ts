import { describe, expect, it } from 'vitest';
import { toPaise } from '../money/paise';
import {
  chooseMatch,
  fitsBalance,
  orderMoves,
  owedOn,
  shareNote,
  shareReceipt,
  spreadPayment,
  takeBack,
  takeOff,
  type MilestoneFacts,
  type ReconcileCandidate,
} from './reconcile';

// TC3 (docs/03-roadmap-appendix/phase5.md §7.1, §13): every match path, a receipt across
// milestones, a credit note from the last, a payment taken back, and the order's moves. Amounts are
// synthetic test values.

const candidate = (over: Partial<ReconcileCandidate> = {}): ReconcileCandidate => ({
  orderId: 'order-1',
  refType: 'sales_order',
  refId: 'order-1',
  method: 'buyer_order_no',
  state: 'confirmed',
  planned: true,
  owed: '10000.00',
  noteRoom: '10000.00',
  ...over,
});

const receipt = (amount = '4000.00', usable = true) => ({
  type: 'receipt' as const,
  amount,
  usable,
});

describe('chooseMatch (question 5 (a))', () => {
  it('links by Buyer Order No. to the one order it names', () => {
    const byNumber = candidate();
    const byGstin = candidate({ orderId: 'order-2', refId: 'order-2', method: 'gstin' });
    expect(chooseMatch(receipt(), [byNumber, byGstin])).toEqual({
      matched: true,
      candidate: byNumber,
    });
  });

  it("takes an order's own number over its proforma's when both name it", () => {
    const proforma = candidate({ refType: 'proforma', refId: 'proforma-1' });
    const order = candidate();
    expect(chooseMatch(receipt(), [proforma, order])).toEqual({ matched: true, candidate: order });
    expect(chooseMatch(receipt(), [proforma])).toEqual({ matched: true, candidate: proforma });
  });

  it('never falls back to the GSTIN when the number names two orders', () => {
    const two = [candidate(), candidate({ orderId: 'order-2', refId: 'order-2' })];
    const byGstin = candidate({ orderId: 'order-3', refId: 'order-3', method: 'gstin' });
    expect(chooseMatch(receipt(), [...two, byGstin])).toEqual({
      matched: false,
      why: 'several_candidates',
    });
  });

  it("falls back to the party's GSTIN only when the number names nothing, and only if unique", () => {
    const one = candidate({ method: 'gstin' });
    expect(chooseMatch(receipt(), [one])).toEqual({ matched: true, candidate: one });
    expect(
      chooseMatch(receipt(), [one, candidate({ orderId: 'order-2', method: 'gstin' })]),
    ).toEqual({ matched: false, why: 'several_candidates' });
    expect(chooseMatch(receipt(), [])).toEqual({ matched: false, why: 'no_candidate' });
  });

  it('leaves a sale or credit note for a closed or cancelled order, and a cancelled or optional voucher, to Accounts', () => {
    for (const type of ['sales', 'credit_note'] as const) {
      for (const state of ['closed', 'cancelled']) {
        // Nothing of the order was credited, and nothing of its sales is left to credit.
        const over = { state, owed: '0.00', noteRoom: '0.00' };
        expect(chooseMatch({ ...receipt(), type }, [candidate(over)])).toEqual({
          matched: false,
          why: 'order_not_open',
        });
      }
    }
    expect(chooseMatch(receipt('4000.00', false), [candidate()])).toEqual({
      matched: false,
      why: 'unusable',
    });
  });

  it('links a credit note only at or below what the order still owes, and nothing not planned', () => {
    expect(chooseMatch(receipt('10000.00'), [candidate()]).matched).toBe(true);
    expect(chooseMatch({ ...receipt('10000.01'), type: 'credit_note' }, [candidate()])).toEqual({
      matched: false,
      why: 'over_balance',
    });
    expect(chooseMatch(receipt(), [candidate({ planned: false })])).toEqual({
      matched: false,
      why: 'not_planned',
    });
  });

  it('takes what is owed of a receipt that names its order: nothing where it owes nothing, or is cancelled', () => {
    const fits = (over: Partial<ReconcileCandidate>, amount = '12000.00') =>
      chooseMatch(receipt(amount), [candidate(over)]).matched;
    expect(fits({})).toBe(true);
    // Paid twice: all of the second receipt is to give back, also once the order is closed.
    expect(fits({ owed: '0.00' })).toBe(true);
    expect(fits({ state: 'closed', owed: '0.00' })).toBe(true);
    // The GSTIN alone does not say it is its own.
    expect(fits({ method: 'gstin' })).toBe(false);
    expect(fits({ owed: '0.00', method: 'gstin' })).toBe(false);
    expect(fits({ state: 'closed', owed: '0.00', method: 'gstin' })).toBe(false);
    expect(fits({ state: 'cancelled', owed: '0.00' })).toBe(true);
    expect(fits({ state: 'cancelled', method: 'gstin' })).toBe(false);
    // A credit note is no money to give back.
    const note = (over: Partial<ReconcileCandidate>, amount = '12000.00') =>
      chooseMatch({ type: 'credit_note', amount, usable: true }, [candidate(over)]).matched;
    expect(note({})).toBe(false);
    // But where its goods were credited, up to what is left of the order, also after it closed.
    expect(note({ noteRoom: '12000.00' })).toBe(true);
    expect(note({ noteRoom: '12000.00' }, '12000.01')).toBe(false);
    expect(note({ noteRoom: '12000.00', method: 'gstin' })).toBe(false);
    expect(note({ state: 'closed', owed: '0.00', noteRoom: '12000.00' })).toBe(true);
    expect(note({ state: 'closed', owed: '0.00', noteRoom: '0.00' })).toBe(false);
    expect(note({ state: 'cancelled', owed: '0.00', noteRoom: '12000.00' })).toBe(true);
    expect(note({ state: 'cancelled', owed: '0.00', noteRoom: '0.00' })).toBe(false);
  });

  it('links a sale whatever the order owes', () => {
    expect(
      chooseMatch({ type: 'sales', amount: '99999.00', usable: true }, [
        candidate({ owed: '0.00' }),
      ]).matched,
    ).toBe(true);
    expect(
      fitsBalance('sales', '1.00', { planned: false, owed: '0.00', noteRoom: '0.00' }, true),
    ).toEqual({
      fits: true,
    });
  });
});

const ADVANCE: MilestoneFacts = {
  id: 'm1',
  seq: 1,
  amount: '5000.00',
  paidAmount: '0.00',
  state: 'due',
  dueOn: '2026-11-01',
};
const BALANCE: MilestoneFacts = {
  id: 'm2',
  seq: 2,
  amount: '5000.00',
  paidAmount: '0.00',
  state: 'pending',
  dueOn: null,
};
const milestones = (): MilestoneFacts[] => [ADVANCE, BALANCE];

describe('shareReceipt', () => {
  it.each([
    ['7000.00', 'confirmed', 1_000_000n, '7000.00', '0.00'],
    ['10000.00', 'confirmed', 1_000_000n, '10000.00', '0.00'],
    ['10000.01', 'confirmed', 1_000_000n, '10000.00', '0.01'],
    ['500.00', 'cancelled', 1_000_000n, '0.00', '500.00'],
    ['500.00', 'confirmed', 0n, '0.00', '500.00'],
    ['500.00', 'closed', 0n, '0.00', '500.00'],
  ] as const)('of %s on an order %s that owes %s paise', (amount, state, owed, applied, over) => {
    expect(shareReceipt({ amount }, { state, owed })).toEqual({ applied, over });
  });
});

describe('shareNote', () => {
  it.each([
    // [note, state, owed in paise, what the customer had paid, what it takes off, what is owed back]
    ['4000.00', 'dispatched', 500_000n, '0.00', '4000.00', '0.00'],
    ['4000.00', 'invoiced', 100_000n, '9000.00', '1000.00', '3000.00'],
    ['4000.00', 'closed', 0n, '10000.00', '0.00', '4000.00'],
    // Part of it was waived before the goods came back: that was never paid, so it is not owed back.
    ['4000.00', 'closed', 0n, '1500.00', '0.00', '1500.00'],
    // A cancelled order owes back what it was paid already, whatever its credit note says.
    ['4000.00', 'cancelled', 0n, '10000.00', '0.00', '0.00'],
  ] as const)(
    'of %s on an order %s that owes %s paise, paid %s',
    (amount, state, owed, paidKept, applied, creditOver) => {
      expect(shareNote(amount, { state, owed, noteRoom: '4000.00', paidKept })).toEqual({
        applied,
        creditOver,
      });
    },
  );

  it('refuses more than the order has room for', () => {
    expect(() =>
      shareNote('4000.01', {
        state: 'invoiced',
        owed: 100_000n,
        noteRoom: '4000.00',
        paidKept: '9000.00',
      }),
    ).toThrow(expect.objectContaining({ code: 'conflict' }) as Error);
  });
});

describe('takeOff: goods that came back and were never invoiced', () => {
  it('lowers what no invoice asks for first, from the last payment, and cancels one with nothing left', () => {
    const invoiced = { ...BALANCE, id: 'inv', seq: 3, splitFrom: 'm2', invoicedOn: '2026-12-01' };
    expect(takeOff([ADVANCE, BALANCE, invoiced], '6000.00', '0.00')).toEqual({
      rows: [
        { id: 'm2', amount: '5000.00', from: 'pending', event: 'cancel', to: 'cancelled' },
        { id: 'm1', amount: '4000.00', from: 'due', event: null, to: 'due' },
      ],
      over: '0.00',
    });
  });

  it('gives back what was paid of the goods, and never more than was paid', () => {
    const paid: MilestoneFacts = { ...ADVANCE, state: 'paid', paidAmount: '5000.00' };
    const part: MilestoneFacts = { ...BALANCE, state: 'part_paid', paidAmount: '2000.00' };
    expect(takeOff([paid, part], '6000.00', '7000.00')).toEqual({
      rows: [{ id: 'm2', amount: '2000.00', from: 'part_paid', event: 'pay', to: 'paid' }],
      over: '3000.00',
    });
    expect(takeOff([{ ...ADVANCE, state: 'waived' }], '5000.00', '0.00')).toEqual({
      rows: [],
      over: '0.00',
    });
  });

  it.each(['0.01', '4999.99', '5000.00', '9999.99', '10000.00'])(
    'takes %s off and gives it back, to the paisa',
    (amount) => {
      const { rows, over } = takeOff(milestones(), amount, '10000.00');
      const left = rows.reduce(
        (sum, r) => sum + (r.to === 'cancelled' ? 0n : toPaise(r.amount)),
        milestones()
          .filter((m) => !rows.some((r) => r.id === m.id))
          .reduce((sum, m) => sum + toPaise(m.amount), 0n),
      );
      expect(1_000_000n - left + toPaise(over)).toBe(toPaise(amount));
    },
  );
});

describe('spreadPayment', () => {
  it('pays the oldest invoice first and what no invoice asks for last; a credit note the newest first', () => {
    const rest = { ...BALANCE, id: 'rest' };
    const older = { ...BALANCE, id: 'older', seq: 4, splitFrom: 'rest', invoicedOn: '2026-11-01' };
    const newer = { ...BALANCE, id: 'newer', seq: 3, splitFrom: 'rest', invoicedOn: '2026-12-01' };
    const paid = (from: 'first' | 'last') =>
      spreadPayment([ADVANCE, rest, newer, older], '16000.00', from).map((c) => c.milestoneId);
    expect(paid('first')).toEqual(['m1', 'older', 'newer', 'rest']);
    expect(paid('last')).toEqual(['newer', 'older', 'rest', 'm1']);
  });

  it('pays a receipt over the milestones in order', () => {
    expect(spreadPayment(milestones(), '7000.00', 'first')).toEqual([
      {
        milestoneId: 'm1',
        amount: '5000.00',
        from: 'due',
        event: 'pay',
        to: 'paid',
        paidAfter: '5000.00',
      },
      {
        milestoneId: 'm2',
        amount: '2000.00',
        from: 'pending',
        event: 'pay_part',
        to: 'part_paid',
        paidAfter: '2000.00',
      },
    ]);
  });

  it('takes a credit note from the last milestone', () => {
    expect(spreadPayment(milestones(), '1500.50', 'last')).toEqual([
      {
        milestoneId: 'm2',
        amount: '1500.50',
        from: 'pending',
        event: 'pay_part',
        to: 'part_paid',
        paidAfter: '1500.50',
      },
    ]);
  });

  it('skips what is paid or waived, and refuses more than is owed', () => {
    const rows: MilestoneFacts[] = [
      { ...ADVANCE, state: 'waived' },
      { ...BALANCE, paidAmount: '1000.00', state: 'part_paid' },
    ];
    expect(owedOn(rows)).toBe(400_000n);
    expect(spreadPayment(rows, '4000.00', 'first')).toEqual([
      expect.objectContaining({ milestoneId: 'm2', amount: '4000.00', event: 'pay', to: 'paid' }),
    ]);
    expect(() => spreadPayment(rows, '4000.01', 'first')).toThrow(
      expect.objectContaining({
        code: 'conflict',
        details: { reason: 'reconciliation_over_balance' },
      }) as Error,
    );
    expect(() => spreadPayment([], '1.00', 'first')).toThrow(
      expect.objectContaining({
        details: { reason: 'reconciliation_not_planned' },
      }) as Error,
    );
  });
});

describe('takeBack', () => {
  const m = (over: Partial<MilestoneFacts>): MilestoneFacts => ({ ...ADVANCE, ...over });

  it('leaves a milestone others still pay part of part paid', () => {
    expect(takeBack(m({ paidAmount: '5000.00', state: 'paid' }), '2000.00')).toMatchObject({
      event: 'unpay_part',
      to: 'part_paid',
      paidAfter: '3000.00',
    });
    expect(takeBack(m({ paidAmount: '3000.00', state: 'part_paid' }), '1000.00')).toMatchObject({
      event: null,
      to: 'part_paid',
      paidAfter: '2000.00',
    });
  });

  it('makes a milestone due again only if it had fallen due', () => {
    expect(takeBack(m({ paidAmount: '5000.00', state: 'paid' }), '5000.00')).toMatchObject({
      event: 'unpay',
      to: 'due',
      paidAfter: '0.00',
    });
    expect(
      takeBack(m({ paidAmount: '500.00', state: 'part_paid', dueOn: null }), '500.00'),
    ).toMatchObject({ event: 'unpay_pending', to: 'pending' });
  });

  it('keeps a waived or cancelled milestone as it is', () => {
    expect(takeBack(m({ paidAmount: '500.00', state: 'waived' }), '500.00')).toMatchObject({
      event: null,
      to: 'waived',
      paidAfter: '0.00',
    });
  });
});

describe('orderMoves', () => {
  it('invoices a dispatched order with a sale linked, and closes it once nothing is owed', () => {
    expect(orderMoves('dispatched', { salesLinked: true, owed: 1n })).toEqual([
      { event: 'invoice', from: 'dispatched', to: 'invoiced' },
    ]);
    expect(orderMoves('dispatched', { salesLinked: true, owed: 0n })).toEqual([
      { event: 'invoice', from: 'dispatched', to: 'invoiced' },
      { event: 'close', from: 'invoiced', to: 'closed' },
    ]);
    expect(orderMoves('invoiced', { salesLinked: true, owed: 0n })).toEqual([
      { event: 'close', from: 'invoiced', to: 'closed' },
    ]);
  });

  it('waits for the dispatch before invoicing an order', () => {
    expect(orderMoves('confirmed', { salesLinked: true, owed: 0n })).toEqual([]);
  });

  it('takes a closed order back as far as its vouchers now say', () => {
    expect(orderMoves('closed', { salesLinked: true, owed: 5n })).toEqual([
      { event: 'reopen', from: 'closed', to: 'invoiced' },
    ]);
    expect(orderMoves('closed', { salesLinked: false, owed: 0n })).toEqual([
      { event: 'reopen', from: 'closed', to: 'invoiced' },
      { event: 'uninvoice', from: 'invoiced', to: 'dispatched' },
    ]);
    expect(orderMoves('closed', { salesLinked: true, owed: 0n })).toEqual([]);
  });

  it('closes an order whose goods all came back credited and were never invoiced, without a sale', () => {
    const gone = { salesLinked: false, goodsGone: true };
    expect(orderMoves('dispatched', { ...gone, owed: 0n })).toEqual([
      { event: 'close_returned', from: 'dispatched', to: 'closed' },
    ]);
    expect(orderMoves('dispatched', { ...gone, owed: 100n })).toEqual([]);
    // It stays closed though no sale is linked, and opens again as goods or money change.
    expect(orderMoves('closed', { ...gone, owed: 0n })).toEqual([]);
    expect(orderMoves('closed', { ...gone, owed: 100n })).toEqual([
      { event: 'reopen', from: 'closed', to: 'invoiced' },
      { event: 'uninvoice', from: 'invoiced', to: 'dispatched' },
    ]);
    // A sale that comes after all is followed like any other.
    expect(orderMoves('dispatched', { salesLinked: true, goodsGone: true, owed: 0n })).toEqual([
      { event: 'invoice', from: 'dispatched', to: 'invoiced' },
      { event: 'close', from: 'invoiced', to: 'closed' },
    ]);
  });
});
