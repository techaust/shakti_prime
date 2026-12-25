// @vitest-environment jsdom
import type { OrderPaymentsDto, PaymentMilestoneDto } from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ActionResult } from '../../actions/result';
import { button, click, heldAction, mount, settled, type, unmount } from '../../testing/mount';
import { OrderPaymentsPanel } from './order-payments-panel';

// An Executive decides on a payment the goods wait for: waived, it is gone; let go, the goods leave
// and it stays owed (docs/runs/phase7/fu-goods-and-money.md, point 1).

const actions = vi.hoisted(() => ({
  getOrderPayments: vi.fn(),
  issueProforma: vi.fn(),
  planMilestones: vi.fn(),
  cancelProforma: vi.fn(),
  letGoMilestone: vi.fn(),
  waiveMilestone: vi.fn(),
}));
vi.mock('../../actions/finance', () => actions);
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const id = (n: number) => `01990000-0000-7000-8000-00000000000${String(n)}`;
const milestone = (n: number, over: Partial<PaymentMilestoneDto>): PaymentMilestoneDto => ({
  id: id(n),
  entityId: 1,
  orderId: id(9),
  seq: n,
  key: `k${String(n)}`,
  label: 'Balance',
  percent: '50.00',
  amount: '20000.00',
  paidAmount: '0.00',
  dueRule: 'before_dispatch',
  dueDays: null,
  loanGate: 'none',
  state: 'pending',
  dueOn: null,
  invoicedOn: null,
  waivedAt: null,
  waivedByName: null,
  waiveReason: null,
  letGoAt: null,
  letGoByName: null,
  letGoReason: null,
  ...over,
});
const letGo = {
  letGoAt: '2026-12-24T06:00:00.000Z',
  letGoByName: 'Asha Verma',
  letGoReason: 'An old customer',
  state: 'due',
  dueOn: '2026-12-24',
} as const;
const view = (
  milestones: PaymentMilestoneDto[],
  over: Partial<OrderPaymentsDto> = {},
): OrderPaymentsDto => ({
  entityId: 1,
  orderId: id(9),
  dispatchGate: 'open',
  proformas: [],
  milestones,
  planFailure: null,
  canIssue: false,
  canPlan: false,
  canWaive: true,
  canCancelProforma: false,
  ...over,
});

const words = en.finance;
const names = () =>
  [...document.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'));
const asked = () => document.querySelector<HTMLElement>('[role="dialog"]');
const why = () => {
  const box = asked()?.querySelector('textarea');
  if (!box) throw new Error('no box for the reason');
  return box;
};
const confirm = () => {
  const found = asked()?.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!found) throw new Error('no button to confirm with');
  return found;
};

let held: ReturnType<typeof heldAction<ActionResult<unknown>>>;
beforeEach(() => {
  vi.clearAllMocks();
  held = heldAction();
  actions.letGoMilestone.mockImplementation(held.action);
});
afterEach(unmount);

describe('an Executive on the payments of an order', () => {
  it('may let the goods go before a payment they wait for, and no other', async () => {
    await mount(
      <OrderPaymentsPanel
        initial={view([
          milestone(1, { label: 'Advance', dueRule: 'on_confirmation', state: 'due' }),
          milestone(2, {}),
          milestone(3, { label: 'Second', ...letGo }),
          milestone(4, { label: 'Third', state: 'paid', paidAmount: '20000.00' }),
        ])}
      />,
    );
    // Each stands once in the table and once in the phone's list.
    expect(new Set(names())).toEqual(
      new Set([
        'Waive Advance',
        'Let the goods go before Balance is paid',
        'Waive Balance',
        'Waive Second',
      ]),
    );
    expect(document.body.textContent).toContain(
      'The goods were let go by Asha Verma: An old customer',
    );
  });

  it('sends the sum it was decided on, and is shown one that moved before it is agreed to', async () => {
    await mount(<OrderPaymentsPanel initial={view([milestone(2, {})])} />);
    await click(button(words.tab.letGo));
    await settled();
    expect(asked()?.textContent).toContain('The customer still owes it, and it is due from today.');
    await type(why(), 'An old customer');
    await click(confirm());
    const sent = {
      entityId: 1,
      milestoneId: id(2),
      reason: 'An old customer',
      seen: { state: 'pending', amount: '20000.00', paidAmount: '0.00' },
    };
    expect(held.action.mock.calls[0]?.[0]).toEqual(sent);
    await held.answer(0, {
      ok: false,
      error: 'changed_since_read',
      asRead: {
        changed: ['state', 'paidAmount'],
        now: { state: 'part_paid', paidAmount: '5000.00' },
        by: null,
        at: null,
      },
    });
    await settled();
    expect(asked()?.textContent).toContain('₹5,000.00');
    expect(asked()?.textContent).toContain(words.state.part_paid);
    await click(confirm());
    expect(held.action.mock.calls[1]?.[0]).toEqual({
      ...sent,
      seen: { state: 'part_paid', amount: '20000.00', paidAmount: '5000.00' },
    });
  });

  it('nobody else is offered it, and a dealer without days is said to hold the order', async () => {
    await mount(<OrderPaymentsPanel initial={view([milestone(2, {})], { canWaive: false })} />);
    expect(names()).toEqual([]);
    await unmount();
    await mount(
      <OrderPaymentsPanel
        initial={view([], { planFailure: 'dealer_days_missing', canPlan: true })}
      />,
    );
    expect(document.body.textContent).toContain('the dealer has no credit days');
  });
});
