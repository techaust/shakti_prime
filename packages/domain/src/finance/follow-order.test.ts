import { describe, expect, it } from 'vitest';
import { toPaise } from '../money/paise';
import {
  followMilestones,
  type FollowedMilestone,
  type MatchedSale,
  type OrderFacts,
  type RuledMilestone,
} from './follow-order';
import type { OrderLoan } from './plan-milestones';
import { spreadPayment, takeBack } from './reconcile';

const TODAY = '2026-12-25';
const NO_LOAN: OrderLoan = { loanState: null, waived: false };

const credit = (amount: string, more: Partial<RuledMilestone> = {}): RuledMilestone => ({
  id: 'credit',
  seq: 1,
  amount,
  paidAmount: '0.00',
  state: 'pending',
  dueOn: null,
  dueRule: 'days_after_invoice',
  dueDays: 30,
  loanGate: 'none',
  splitFrom: null,
  invoiceLinkId: null,
  invoicedOn: null,
  ...more,
});
const sale = (linkId: string, date: string, amount: string): MatchedSale => ({
  linkId,
  date,
  amount,
});
const order = (grandTotal: string, more: Partial<OrderFacts> = {}): OrderFacts => ({
  state: 'partially_dispatched',
  grandTotal,
  confirmedOn: '2026-11-01',
  readyOn: null,
  installedOn: null,
  sales: [],
  ...more,
});

/** The order followed, and all its payments as they then stand. */
function followed(
  rows: readonly RuledMilestone[],
  facts: OrderFacts,
  { today = TODAY, loan = NO_LOAN }: { today?: string; loan?: OrderLoan } = {},
): FollowedMilestone[] {
  let n = rows.length;
  const changed = followMilestones(rows, facts, loan, today, () => `new-${String((n += 1))}`);
  const kept = rows.filter((r) => !changed.some((c) => c.id === r.id));
  return [...kept.map((r) => ({ ...r, isNew: false, events: [] })), ...changed].sort(
    (a, b) => a.seq - b.seq,
  );
}
const told = (rows: readonly RuledMilestone[]) =>
  rows.map(
    (m) => `${m.state} ${m.paidAmount}/${m.amount} ${m.dueOn ?? '-'} ${m.invoicedOn ?? '-'}`,
  );

describe('followMilestones: each invoice asks for its own share on its own day', () => {
  it('parts two halves by two invoices, each due so many days after its own', () => {
    const half = order('154614.00', { sales: [sale('a', '2026-11-20', '77307.00')] });
    const first = followed([credit('154614.00')], half);
    expect(told(first)).toEqual([
      'pending 0.00/77307.00 - -',
      'due 0.00/77307.00 2026-12-20 2026-11-20',
    ]);
    const both = followed(first, {
      ...half,
      sales: [...half.sales, sale('b', '2026-12-10', '77307.00')],
    });
    expect(told(both)).toEqual([
      'pending 0.00/77307.00 - 2026-12-10',
      'due 0.00/77307.00 2026-12-20 2026-11-20',
    ]);
  });

  it('one invoice for the whole order takes the payment itself, and no other is made', () => {
    const rows = followed(
      [credit('77307.00')],
      order('77307.00', { sales: [sale('a', '2026-11-25', '77307.00')] }),
    );
    expect(told(rows)).toEqual(['due 0.00/77307.00 2026-12-25 2026-11-25']);
  });

  it('takes the same part of the payment as the invoice is of the order, where half was asked before', () => {
    const rows = followed(
      [
        credit('50000.00', {
          id: 'advance',
          dueRule: 'on_confirmation',
          dueDays: null,
          state: 'paid',
          paidAmount: '50000.00',
          dueOn: '2026-11-01',
        }),
        credit('50000.00', { id: 'rest', seq: 2 }),
      ],
      order('100000.00', { sales: [sale('a', '2026-11-20', '33333.33')] }),
    );
    expect(told(rows).slice(1)).toEqual([
      'pending 0.00/33333.33 - -',
      'due 0.00/16666.67 2026-12-20 2026-11-20',
    ]);
  });

  it('asks a rupee no invoice covers from the newest invoice, once all is sent and invoiced', () => {
    const sales = [sale('a', '2026-11-01', '77307.00'), sale('b', '2026-11-10', '77307.00')];
    const open = followed([credit('154615.00')], order('154615.00', { sales }));
    expect(told(open)[0]).toBe('pending 0.00/1.00 - -');
    const rows = followed(open, order('154615.00', { sales, state: 'invoiced' }));
    expect(told(rows)[0]).toBe('due 0.00/1.00 2026-12-10 -');
  });

  it('counts what was paid before an invoice towards it, and never asks for it again', () => {
    const prepaid = credit('100000.00', { state: 'part_paid', paidAmount: '30000.00' });
    const one = followed(
      [prepaid],
      order('100000.00', { sales: [sale('a', '2026-11-01', '50000.00')] }),
    );
    expect(told(one)).toEqual([
      'part_paid 30000.00/80000.00 - -',
      'due 0.00/20000.00 2026-12-01 2026-11-01',
    ]);
    // An invoice wholly covered asks for nothing.
    expect(
      told(
        followed([prepaid], order('100000.00', { sales: [sale('a', '2026-11-01', '30000.00')] })),
      ),
    ).toEqual(['part_paid 30000.00/100000.00 - -']);
  });

  it('gives a payment back to wait when its invoice went, and the changed invoice takes it again', () => {
    const facts = order('77307.00', { sales: [sale('a', '2026-11-01', '77307.00')] });
    const due = followed([credit('77307.00')], facts);
    const gone = followed(due, { ...facts, sales: [] });
    expect(told(gone)).toEqual(['pending 0.00/77307.00 - -']);
    expect(gone[0]?.events).toEqual(['uninvoice']);
    // Altered in Tally: the old match and the new one in the same look.
    const altered = followed(due, { ...facts, sales: [sale('b', '2026-11-03', '77307.00')] });
    expect(told(altered)).toEqual(['due 0.00/77307.00 2026-12-03 2026-11-03']);
  });

  it('parts nothing of a waived payment', () => {
    const waived = credit('77307.00', { state: 'waived' });
    expect(
      followMilestones(
        [waived],
        order('77307.00', { sales: [sale('a', '2026-11-01', '77307.00')] }),
        NO_LOAN,
        TODAY,
        () => 'x',
      ),
    ).toEqual([]);
  });
});

describe('followMilestones: whose day has come', () => {
  const plain = (more: Partial<RuledMilestone>) => credit('1000.00', { dueDays: null, ...more });

  it('a payment before dispatch from the day of the first challan, a part paid one too', () => {
    const facts = order('2000.00', { state: 'confirmed', readyOn: '2026-12-20' });
    expect(told(followed([plain({ dueRule: 'before_dispatch' })], facts))).toEqual([
      'due 0.00/1000.00 2026-12-20 -',
    ]);
    expect(
      told(
        followed(
          [plain({ dueRule: 'before_dispatch', state: 'part_paid', paidAmount: '400.00' })],
          facts,
        ),
      ),
    ).toEqual(['part_paid 400.00/1000.00 2026-12-20 -']);
    expect(told(followed([plain({ dueRule: 'before_dispatch' })], order('2000.00')))).toEqual([
      'pending 0.00/1000.00 - -',
    ]);
  });

  it('a payment on installation from the day it was done', () => {
    const facts = order('2000.00', { installedOn: '2026-12-24' });
    expect(told(followed([plain({ dueRule: 'on_installation' })], facts))).toEqual([
      'due 0.00/1000.00 2026-12-24 -',
    ]);
  });

  it('waits a day short, and while the loan holds it', () => {
    const facts = order('77307.00', { sales: [sale('a', '2026-11-26', '77307.00')] });
    expect(told(followed([credit('77307.00')], facts))).toEqual([
      'pending 0.00/77307.00 - 2026-11-26',
    ]);
    const held = plain({ dueRule: 'on_confirmation', loanGate: 'sanctioned' });
    const applied: OrderLoan = { loanState: 'applied', waived: false };
    expect(followMilestones([held], facts, applied, TODAY, () => 'x')).toEqual([]);
    expect(
      followMilestones([held], facts, { loanState: 'sanctioned', waived: false }, TODAY, () => 'x'),
    ).toMatchObject([{ state: 'due', dueOn: '2026-11-01' }]);
  });
});

describe('followMilestones: whatever happens, in whatever order', () => {
  /** A small seeded generator, so a failure can be run again from the seed it prints. */
  const seeded = (seed: number) => () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return seed / 2_147_483_648;
  };

  it('the payments add up to the order, what is paid is kept, and a second look changes nothing', () => {
    const seed = Number(process.env.FOLLOW_SEED ?? Math.floor(Math.random() * 1e9));
    const random = seeded(seed);
    const paise = (max: number) => (Math.floor(random() * max) / 100 + 0.01).toFixed(2);
    for (let run = 0; run < 300; run += 1) {
      const grand = paise(20_000_000);
      const state = random() < 0.3 ? ('invoiced' as const) : ('dispatched' as const);
      let rows: RuledMilestone[] = [credit(grand)];
      let sales: MatchedSale[] = [];
      const receipts: { milestoneId: string; amount: string }[] = [];
      for (let step = 0; step < 12; step += 1) {
        const what = random();
        if (what < 0.45) {
          sales = [
            ...sales,
            sale(
              `s${String(run)}-${String(step).padStart(2, '0')}`,
              `2026-${random() < 0.5 ? '11' : '12'}-${String(1 + Math.floor(random() * 24)).padStart(2, '0')}`,
              paise(9_000_000),
            ),
          ];
        } else if (what < 0.65 && sales.length > 0) {
          sales = sales.filter((_, i) => i !== Math.floor(random() * sales.length));
        } else if (what < 0.9) {
          const owed = rows.reduce((s, m) => s + toPaise(m.amount) - toPaise(m.paidAmount), 0n);
          if (owed > 1n) {
            const take = paise(Number(owed));
            for (const c of spreadPayment(rows, take, random() < 0.8 ? 'first' : 'last')) {
              receipts.push({ milestoneId: c.milestoneId, amount: c.amount });
              rows = rows.map((m) =>
                m.id === c.milestoneId ? { ...m, paidAmount: c.paidAfter, state: c.to } : m,
              );
            }
          }
        } else {
          const back = receipts.pop();
          const row = rows.find((m) => m.id === back?.milestoneId);
          if (back !== undefined && row !== undefined) {
            const c = takeBack(row, back.amount);
            rows = rows.map((m) =>
              m.id === row.id ? { ...m, paidAmount: c.paidAfter, state: c.to } : m,
            );
          }
        }
        const facts = order(grand, { sales, state });
        const paid = rows.reduce((s, m) => s + toPaise(m.paidAmount), 0n);
        rows = followed(rows, facts);
        const at = `FOLLOW_SEED=${String(seed)}, order ${String(run)}, step ${String(step)}`;
        expect(
          rows.reduce((s, m) => s + toPaise(m.amount), 0n),
          at,
        ).toBe(toPaise(grand));
        expect(
          rows.reduce((s, m) => s + toPaise(m.paidAmount), 0n),
          at,
        ).toBe(paid);
        expect(
          rows.every((m) => toPaise(m.paidAmount) <= toPaise(m.amount)),
          at,
        ).toBe(true);
        expect(
          followMilestones(rows, facts, NO_LOAN, TODAY, () => 'again'),
          at,
        ).toEqual([]);
        // Never more is asked for than the invoices whose day has come.
        const come = sales
          .filter((s) => s.date <= '2026-11-25')
          .reduce((s, x) => s + toPaise(x.amount), 0n);
        const asked = rows
          .filter((m) => m.dueOn !== null && m.state !== 'paid')
          .reduce((s, m) => s + toPaise(m.amount) - toPaise(m.paidAmount), 0n);
        if (state === 'dispatched') expect(asked <= come || asked === 0n, at).toBe(true);
      }
    }
  });
});
