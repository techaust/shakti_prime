// @vitest-environment jsdom
import type { DealerOrderCreditDto, SalesOrderDto } from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ActionResult } from '../../actions/result';
import { click, heldAction, mount, settled, type, unmount } from '../../testing/mount';
import { OrderQuestions } from './order-questions';

// Releasing a held order: a dealer who has no credit days is given them there, since the order's
// payments are planned by them.

const actions = vi.hoisted(() => ({ cancelOrder: vi.fn(), releaseOrderCredit: vi.fn() }));
vi.mock('../../actions/orders', () => actions);
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const order = {
  id: '01990000-0000-7000-8000-00000000f101',
  entityId: 1,
  soNo: 'SO-1184',
  customerName: 'Marwar Pumps',
  state: 'draft',
  canRelease: true,
  canCancel: false,
} as SalesOrderDto;
const credit = (creditDays: number | null): DealerOrderCreditDto => ({
  owes: '5000.00',
  owesWithOrder: '18440.00',
  limit: null,
  left: null,
  over: null,
  creditDays,
  oldestInvoiceNo: null,
  oldestInvoiceAgeDays: null,
  hold: 'credit_limit_missing',
});
const seen = {
  owesWithOrder: '18440.00',
  limit: null,
  creditDays: null,
  oldestInvoiceNo: null,
};

const words = en.orders.release;
const asked = () => document.querySelector<HTMLElement>('[role="alertdialog"], [role="dialog"]');
const days = () => asked()?.querySelector('input') ?? null;
const box = <T extends Element>(found: T | null | undefined): T => {
  if (!found) throw new Error('not on the question');
  return found;
};
const reason = () => box(asked()?.querySelector('textarea'));
const confirm = () => box(asked()?.querySelector<HTMLButtonElement>('button[type="submit"]'));

let held: ReturnType<typeof heldAction<ActionResult<unknown>>>;
beforeEach(async () => {
  vi.clearAllMocks();
  held = heldAction();
  actions.releaseOrderCredit.mockImplementation(held.action);
  await settled();
});
afterEach(unmount);

const release = async (creditDays: number | null) => {
  await mount(
    <OrderQuestions
      order={order}
      credit={credit(creditDays)}
      asking="release"
      moreLabel="More"
      onClose={vi.fn()}
      onDone={vi.fn()}
    />,
  );
  await settled();
  await type(reason(), 'An old customer');
};

describe('releasing a held order', () => {
  it('asks for the days of a dealer who has none, and sends them', async () => {
    await release(null);
    expect(asked()?.textContent).toContain('Marwar Pumps has none yet.');
    for (const wrong of ['', 'ten', '366']) {
      await type(box(days()), wrong);
      await click(confirm());
      expect(asked()?.textContent, wrong).toContain(words.daysInvalid);
    }
    expect(held.action).not.toHaveBeenCalled();
    await type(box(days()), '0');
    await click(confirm());
    expect(held.action.mock.calls[0]?.[0]).toEqual({
      entityId: 1,
      orderId: order.id,
      reason: 'An old customer',
      seen,
      creditDays: 0,
    });
    // Accounts set them meanwhile: they are shown, and none are typed over them.
    await held.answer(0, {
      ok: false,
      error: 'changed_since_read',
      asRead: { changed: ['creditDays'], now: { creditDays: 21 }, by: null, at: null },
    });
    await settled();
    expect(days()).toBeNull();
    await click(confirm());
    expect(held.action.mock.calls[1]?.[0]).toEqual({
      entityId: 1,
      orderId: order.id,
      reason: 'An old customer',
      seen: { ...seen, creditDays: 21 },
    });
  });

  it('asks no days of one who has them', async () => {
    await release(30);
    expect(days()).toBeNull();
    await click(confirm());
    expect(held.action.mock.calls[0]?.[0]).toMatchObject({ seen: { creditDays: 30 } });
    expect(held.action.mock.calls[0]?.[0]).not.toHaveProperty('creditDays');
  });
});
