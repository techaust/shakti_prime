// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ActionResult } from '../../actions/result';
import { button, click, heldAction, mount, settled, unmount } from '../../testing/mount';
import { ListPlace } from './list-place';
import { MatchRecord } from './tally-record-questions';

// What every question of the money screens does (`useAsking`), on the one that matches a record: a
// double press acts once, a refusal is said in the question and leaves it open, a new opening is a
// new act, and the focus stays on the list when the act takes its own button away.

const actions = vi.hoisted(() => ({ linkVoucher: vi.fn(), unlinkVoucher: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('../../actions/reconciliation', () => actions);
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const id = '01990000-0000-7000-8000-000000000001';
const shown = { version: 7, amount: '36000.00', owed: '36500.00' };
const match = (to?: '/finance/reconciliation') => (
  <ListPlace label="Records">
    <MatchRecord
      input={{ entityId: 1, voucherId: id, refType: 'sales_order', refId: id, shown }}
      open="Match"
      label="Match Receipt RCT-1"
      words={{ title: 'Match it?', detail: 'What follows.', confirm: 'Yes', done: 'Matched' }}
      {...(to === undefined ? {} : { to })}
    />
  </ListPlace>
);
const open = async () => {
  await click(button('Match'));
  await settled();
};
const asked = () => document.querySelector<HTMLElement>('[role="alertdialog"], [role="dialog"]');

let held: ReturnType<typeof heldAction<ActionResult<unknown>>>;
beforeEach(() => {
  vi.clearAllMocks();
  held = heldAction();
  actions.linkVoucher.mockImplementation(held.action);
});
afterEach(unmount);

describe('a question of the money screens', () => {
  it('acts once for two presses, then closes and reads the page again', async () => {
    await mount(match());
    await open();
    expect(asked()?.textContent).toContain('What follows.');
    const yes = button('Yes');
    await click(yes);
    await click(yes);
    expect(held.action).toHaveBeenCalledTimes(1);
    expect(held.action.mock.calls[0]?.[0]).toMatchObject({ shown });
    await held.answer(0, { ok: true, data: {} });
    await settled();
    expect(asked()).toBeNull();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('says why it was refused, stays open, and reads the page again once put away', async () => {
    await mount(match());
    await open();
    await click(button('Yes'));
    await held.answer(0, { ok: false, error: 'reconciliation_voucher_missing' });
    await settled();
    expect(asked()?.textContent).toContain(en.errors.reconciliation_voucher_missing);
    expect(router.refresh).not.toHaveBeenCalled();
    await click(button(en.common.notNow));
    await settled();
    expect(asked()).toBeNull();
    expect(router.refresh).toHaveBeenCalledTimes(1);
    // The next opening has no word of the last refusal, and is an act of its own.
    await open();
    expect(asked()?.textContent).not.toContain(en.errors.reconciliation_voucher_missing);
    await click(button('Yes'));
    const [first, second] = held.action.mock.calls;
    expect(second?.[1]).not.toBe(first?.[1]);
  });

  it('opens the next page when the act ends the one it is on', async () => {
    await mount(match('/finance/reconciliation'));
    await open();
    await click(button('Yes'));
    await held.answer(0, { ok: true, data: {} });
    expect(router.push).toHaveBeenCalledWith('/finance/reconciliation');
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
