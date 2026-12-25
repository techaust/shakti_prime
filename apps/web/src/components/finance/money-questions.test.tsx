// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ActionResult } from '../../actions/result';
import { button, click, heldAction, mount, settled, type, unmount } from '../../testing/mount';
import { SettleMoney, TakeSettlementBack, UseLeftOver } from './money-questions';
import { NeverInvoiced } from './never-invoiced';

// The questions about money to give back: what each sends, what it refuses before it is sent, and a
// sum that moved while the question stood open, which is shown before it is agreed to again.

const actions = vi.hoisted(() => ({
  linkRest: vi.fn(),
  neverInvoicedGoods: vi.fn(),
  settleOrderMoney: vi.fn(),
  unsettleOrderMoney: vi.fn(),
}));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('../../actions/reconciliation', () => actions);
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const id = '01990000-0000-7000-8000-000000000001';
const words = en.moneyBack;
const asked = () => document.querySelector<HTMLElement>('[role="alertdialog"], [role="dialog"]');
const amount = () => {
  const box = asked()?.querySelector('input');
  if (!box) throw new Error('no box for the sum');
  return box;
};
const how = () => {
  const box = asked()?.querySelector('textarea');
  if (!box) throw new Error('no box for the words');
  return box;
};
/** The question's own button, not the one of the same name that opened it. */
const confirm = () => {
  const found = asked()?.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!found) throw new Error('no button to confirm with');
  return found;
};

let held: ReturnType<typeof heldAction<ActionResult<unknown>>>;
beforeEach(() => {
  vi.clearAllMocks();
  held = heldAction();
  for (const action of Object.values(actions)) action.mockImplementation(held.action);
});
afterEach(unmount);

describe('settling money to give back', () => {
  const open = async () => {
    await mount(
      <SettleMoney
        entityId={1}
        orderId={id}
        soNo="SO-1120"
        customer="Geeta Sharma"
        owed="30000.00"
      />,
    );
    await click(button(words.settle.open));
    await settled();
  };

  it('sends the sum, the words and what was shown, and nothing before both are there', async () => {
    await open();
    expect(asked()?.textContent).toContain('₹30,000.00 is to be given back to Geeta Sharma');
    expect(amount().value).toBe('30000.00');
    await click(confirm());
    expect(asked()?.textContent).toContain(words.settle.howMissing);
    await type(how(), 'ok');
    await click(confirm());
    expect(asked()?.textContent).toContain(words.settle.howMissing);
    await type(how(), 'Given back at the office on 4 December');
    await type(amount(), '30,000.01');
    await click(confirm());
    expect(asked()?.textContent).toContain('up to ₹30,000.00.');
    expect(held.action).not.toHaveBeenCalled();
    await type(amount(), '10,000');
    await click(confirm());
    expect(held.action.mock.calls[0]?.[0]).toEqual({
      entityId: 1,
      orderId: id,
      amount: '10000.00',
      note: 'Given back at the office on 4 December',
      seen: { owed: '30000.00' },
    });
    await held.answer(0, { ok: true, data: { orderId: id, owed: '20000.00' } });
    await settled();
    expect(asked()).toBeNull();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('shows a sum that moved meanwhile, keeps what was typed, and agrees to the new one', async () => {
    await open();
    await type(how(), 'Given back at the office');
    await click(confirm());
    await held.answer(0, {
      ok: false,
      error: 'changed_since_read',
      asRead: { changed: ['owed'], now: { owed: '20000.00' }, by: null, at: null },
    });
    await settled();
    expect(asked()?.textContent).toContain('₹20,000.00');
    expect(how().value).toBe('Given back at the office');
    // The old sum is more than is owed back now, so it is not sent again.
    await click(confirm());
    expect(held.action).toHaveBeenCalledTimes(1);
    await type(amount(), '20000');
    await click(confirm());
    expect(held.action.mock.calls[1]?.[0]).toMatchObject({
      amount: '20000.00',
      seen: { owed: '20000.00' },
    });
  });
});

describe('taking a settlement back', () => {
  it('asks why, and says it is taken back only then', async () => {
    await mount(<TakeSettlementBack entityId={1} settlementId={id} amount="10000.00" />);
    await click(button(words.takeBack.open));
    await settled();
    await click(confirm());
    expect(asked()?.textContent).toContain(words.takeBack.whyMissing);
    await type(how(), 'Recorded on the wrong order');
    await click(confirm());
    expect(held.action.mock.calls[0]?.[0]).toEqual({
      entityId: 1,
      settlementId: id,
      note: 'Recorded on the wrong order',
    });
  });
});

describe('using what a receipt left over', () => {
  const input = {
    entityId: 1,
    voucherId: id,
    linkId: id,
    orderId: id,
    seen: { left: '5000.00', owed: '9000.00' },
  };
  it.each([
    ['9000.00', 'Order SO-1190 owes ₹9,000.00. The ₹5,000.00 left over is paid off it.'],
    ['5000.00', 'The ₹5,000.00 left over pays all that order SO-1190 still owes.'],
    ['1000.00', 'and the rest stays to be given back.'],
  ])('says what happens to an order that owes %s', async (owed, says) => {
    await mount(
      <UseLeftOver
        input={{ ...input, seen: { left: '5000.00', owed } }}
        record="Receipt RCT-1"
        from="SO-1120"
        order="SO-1190"
        to="/finance/reconciliation"
      />,
    );
    await click(button(words.use.open));
    await settled();
    expect(asked()?.textContent).toContain(says);
    expect(asked()?.textContent).toContain('Receipt RCT-1 stays matched to order SO-1120 as well.');
    await click(confirm());
    expect(held.action.mock.calls[0]?.[0]).toEqual({ ...input, seen: { left: '5000.00', owed } });
    await held.answer(0, { ok: true, data: {} });
    expect(router.push).toHaveBeenCalledWith('/finance/reconciliation');
  });
});

describe('goods that were never invoiced', () => {
  it('sends why and the sum it showed, and asks again of a sum that moved', async () => {
    const never = en.creditNotes.never;
    await mount(<NeverInvoiced entityId={1} creditedId={id} soNo="SO-1120" amount="20000.00" />);
    await click(button(never.open));
    await settled();
    expect(asked()?.textContent).toContain('The ₹20,000.00 for them comes off what order SO-1120');
    await click(confirm());
    expect(asked()?.textContent).toContain(never.whyMissing);
    expect(held.action).not.toHaveBeenCalled();
    await type(how(), 'Came back the same evening');
    await click(confirm());
    expect(held.action.mock.calls[0]?.[0]).toEqual({
      entityId: 1,
      creditedId: id,
      note: 'Came back the same evening',
      seen: { amount: '20000.00' },
    });
  });
});
