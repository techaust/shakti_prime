// @vitest-environment jsdom
import type { DealerStandingRowDto, ItemDetailDto, KitDetailDto } from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import {
  acted,
  button,
  click,
  mount,
  press as pressKey,
  settled,
  unmount,
} from '../../testing/mount';
import { CreditFormDialog } from '../dealer-credit/credit-forms';
import { ApproveList, SheetMore } from '../pricing/sheet-actions';
import { CurveFormDialog } from './curve-form';
import { ItemForm } from './item-form';
import { KitForm } from './kit-form';

// The screens of Prices and items and of Dealer credit when a colleague changed the record while it
// was open here: what was typed stays, what nobody touched follows, and the next press is of that.

const { sent, sheet, router } = vi.hoisted(() => ({
  sent: vi.fn<(input: unknown, key: unknown) => Promise<unknown>>(),
  sheet: vi.fn<() => Promise<unknown>>(),
  router: { push: vi.fn(), refresh: vi.fn() },
}));
vi.mock('../../actions/pricing', () => ({
  approvePriceList: sent,
  archivePriceList: sent,
  readPriceSheet: sheet,
}));
vi.mock('../../actions/dealer-credit', () => ({ readDealerStanding: vi.fn() }));
vi.mock('../../actions/orders', () => ({ setDealerTerms: sent, recordDealerOutstanding: sent }));
vi.mock('../../actions/catalogue', () => ({
  createItem: sent,
  updateItem: sent,
  createKit: sent,
  updateKit: sent,
  setPumpCurve: sent,
  getItem: vi.fn(),
  getKit: vi.fn(),
  listItems: vi.fn(),
}));
vi.mock('../pricing/price-sheet', () => ({
  useTyped: () => ({ allSaved: () => Promise.resolve(true), closed: undefined }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/price-master',
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => {
  sent.mockReset();
  sheet.mockReset().mockResolvedValue({ ok: true, data: { counts: { not_priced: 0 } } });
  router.refresh.mockClear();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
});
afterEach(unmount);

const page = () => document.body.textContent;
function boxOf(selector: string): HTMLInputElement {
  const box = document.querySelector<HTMLInputElement>(selector);
  if (box === null) throw new Error(`no box ${selector}`);
  return box;
}
async function fill(selector: string, value: string) {
  const box = boxOf(selector);
  await acted(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(box, value);
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
async function press(label: string, within?: ParentNode) {
  await click(button(label, within));
  await settled();
}
/** Answers the question that is open. */
const answer = (label: string) =>
  press(label, document.querySelector('[role="alertdialog"]') ?? undefined);
/** The next press is refused, since the facts are `now`. */
const changedMeanwhile = (now: object, changed: string[]) => {
  sent.mockResolvedValueOnce({
    ok: false,
    error: 'changed_since_read',
    asRead: {
      changed,
      by: { kind: 'person', name: 'A colleague' },
      at: '2026-12-24T06:00:00.000Z',
      now,
    },
  });
};
const inputs = () => sent.mock.calls.map(([input]) => input as Record<string, unknown>);

/** The item as its form saves it. */
const opened = {
  sku: 'C-1',
  name: 'Old cable',
  category: 'cable',
  hsn: '8544',
  unit: 'metre',
  isSerialTracked: false,
  isDcr: false,
  almmRef: null,
  specs: {},
  warrantyMonths: null,
  supplierWarrantyMonths: null,
  barcode: null,
  purchaseUnit: null,
  purchaseUnitFactor: null,
  serialPattern: null,
  isStocked: true,
};
const ITEM = {
  ...opened,
  id: 'cable',
  curve: [
    { flowLph: '1000.00', headM: '90.00' },
    { flowLph: '6000.00', headM: '45.50' },
  ],
  updatedAt: '2026-12-24T05:00:00.000Z',
} as unknown as ItemDetailDto;

describe('what a colleague changed while a form was open', () => {
  it('an item: is told, taken into what nobody touched, and agreed to by the next press', async () => {
    await mount(<ItemForm base="/price-master" item={ITEM} />);
    await fill('input[name="name"]', 'New cable');
    const now = {
      ...opened,
      name: 'Their cable',
      hsn: '7413',
      unit: 'nos',
      barcode: 'B-7',
    };
    changedMeanwhile(now, ['name', 'hsn', 'unit', 'barcode']);
    await press(en.catalogue.itemForm.submit);
    expect(inputs()[0]?.seen).toEqual(opened);
    expect(page()).toContain(en.common.changed.heading);
    expect(page()).toContain('A colleague');
    expect(page()).toContain('Their cable');
    expect(page()).not.toContain(en.errors.changed_since_read);

    sent.mockResolvedValueOnce({ ok: true, data: ITEM });
    await press(en.catalogue.itemForm.submit);
    expect(inputs()[1]).toMatchObject({
      name: 'New cable',
      hsn: '7413',
      unit: 'nos',
      barcode: 'B-7',
      seen: now,
    });
  });

  it('an item: counts only what was typed here as a change', async () => {
    await mount(<ItemForm base="/price-master" item={ITEM} />);
    await fill('input[name="name"]', 'New cable');
    const one = page();
    changedMeanwhile({ ...opened, hsn: '7413', unit: 'nos' }, ['hsn', 'unit']);
    await press(en.catalogue.itemForm.submit);
    const words = /1 change/;
    expect(one).toMatch(words);
    expect(page()).toMatch(words);
  });

  const line = (itemId: string, qty: string) => ({
    itemId,
    sku: `S-${itemId}`,
    name: `Part ${itemId}`,
    unit: 'nos',
    qty,
  });
  const KIT = {
    id: 'kit',
    sku: 'K-1',
    name: 'Old kit',
    isActive: true,
    updatedAt: '2026-12-24T05:00:00.000Z',
    components: [{ ...line('pump', '1.000'), itemActive: true }],
  } as unknown as KitDetailDto;

  it('a kit: its new name does not put back the lines', async () => {
    await mount(<KitForm base="/price-master" kit={KIT} />);
    await fill('input[name="name"]', 'New kit');
    const now = {
      sku: 'K-1',
      name: 'Old kit',
      components: [line('pump', '1.000'), line('pipe', '2.000')],
    };
    changedMeanwhile(now, ['components']);
    await press(en.catalogue.kitForm.submit);
    expect(inputs()[0]?.seen).toEqual({
      sku: 'K-1',
      name: 'Old kit',
      components: [line('pump', '1.000')],
    });
    expect(page()).toContain('Part pipe: 2');

    sent.mockResolvedValueOnce({ ok: true, data: KIT });
    await press(en.catalogue.kitForm.submit);
    expect(inputs()[1]).toMatchObject({
      name: 'New kit',
      components: [
        { itemId: 'pump', qty: '1.000' },
        { itemId: 'pipe', qty: '2.000' },
      ],
      seen: now,
    });
  });

  it('a pump’s curve: the points typed here stay, and theirs are shown', async () => {
    await mount(
      <CurveFormDialog item={ITEM} returnFocusTo={() => []} onClose={vi.fn()} onSaved={vi.fn()} />,
    );
    const now = {
      curve: [
        { flowLph: '1000.00', headM: '80.00' },
        { flowLph: '6000.00', headM: '40.00' },
      ],
    };
    changedMeanwhile(now, ['curve']);
    await press(en.catalogue.curveForm.submit);
    expect(page()).toContain('1000.00 litres an hour at 80.00 metres');
    sent.mockResolvedValueOnce({ ok: true, data: ITEM });
    await press(en.catalogue.curveForm.submit);
    expect(inputs()).toMatchObject([
      { points: ITEM.curve, seen: { curve: ITEM.curve } },
      { points: ITEM.curve, seen: now },
    ]);
  });

  it('a dealer’s terms: the days follow, the limit typed here stays', async () => {
    await mount(
      <CreditFormDialog
        kind="terms"
        dealer={
          {
            entityId: 2,
            accountId: 'a',
            name: 'Pumps',
            creditLimit: '100.00',
            creditDays: null,
          } as unknown as DealerStandingRowDto
        }
        company="Shakti Supreme"
        returnFocusTo={() => []}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        onMaybeSaved={vi.fn()}
      />,
    );
    await fill('input[name="creditLimit"]', '901');
    const now = { creditLimit: '500.00', creditDays: 45 };
    changedMeanwhile(now, ['creditLimit', 'creditDays']);
    await press(en.dealerCredit.terms.submit);
    expect(page()).toContain('₹500.00');
    sent.mockResolvedValueOnce({ ok: true, data: now });
    await press(en.dealerCredit.terms.submit);
    expect(inputs()).toMatchObject([
      {
        creditLimit: '901.00',
        creditDays: null,
        seen: { creditLimit: '100.00', creditDays: null },
      },
      { creditLimit: '901.00', creditDays: 45, seen: now },
    ]);
  });
});

describe('a price list a colleague changed while its question was open', () => {
  const approve = en.priceMaster.sheet.approveQuestion;
  const list = { priceListId: 'list', listName: 'Retail, version 2' };
  const theirs = (id: string, price: string) => ({ id, name: `Pump ${id}`, price });

  it('approving: shows the price set since, and the next press agrees to it', async () => {
    const setByOthers = [theirs('a', '100.00')];
    await mount(<ApproveList {...list} from="1 January 2027" setByOthers={setByOthers} />);
    await press(en.priceMaster.sheet.approve);
    const now = { notPriced: 2, setByOthers: [theirs('b', '90.00'), ...setByOthers] };
    changedMeanwhile(now, ['notPriced', 'setByOthers']);
    await answer(approve.confirm);
    expect(inputs()[0]).toEqual({ priceListId: 'list', seen: { notPriced: 0, setByOthers } });
    expect(page()).toContain('Pump b, ₹90.00');
    // The prices behind the question are read again.
    expect(router.refresh).toHaveBeenCalledOnce();
    sent.mockResolvedValueOnce({ ok: true, data: {} });
    await answer('Approve with 2 not priced');
    expect(inputs()[1]).toEqual({ priceListId: 'list', seen: now });
  });

  it('approving: more prices than it can show have to be read on the page first', async () => {
    const screen = (setByOthers: ReturnType<typeof theirs>[]) => (
      <ApproveList {...list} from="1 January 2027" setByOthers={setByOthers} />
    );
    const opened = [theirs('a', '100.00')];
    const five = ['g', 'f', 'e', 'd', 'c'].map((id) => theirs(id, '90.00'));
    const now = { notPriced: 0, setByOthers: five };
    await mount(screen(opened));
    await press(en.priceMaster.sheet.approve);
    changedMeanwhile(now, ['setByOthers']);
    await answer(approve.confirm);
    expect(page()).toContain(en.common.changed.nextOpenAgain);
    expect(page()).not.toContain('Pump g');
    // Pressed again before the page was read again, it still says what the page showed.
    changedMeanwhile(now, ['setByOthers']);
    await answer(approve.confirm);
    expect(page()).toContain(en.common.changed.nextOpenAgain);
    await answer(en.common.changed.openAgain);
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(router.refresh).toHaveBeenCalled();
    // Read again, it goes by that.
    await unmount();
    await mount(screen(five));
    sent.mockResolvedValueOnce({ ok: true, data: {} });
    await press(en.priceMaster.sheet.approve);
    await answer(approve.confirm);
    expect(inputs().map(({ seen }) => seen)).toEqual([
      { notPriced: 0, setByOthers: opened },
      { notPriced: 0, setByOthers: opened },
      now,
    ]);
  });

  it('approving: the price told stands beside a later failure, and is what the next press sends', async () => {
    await mount(<ApproveList {...list} from="1 January 2027" setByOthers={[]} />);
    await press(en.priceMaster.sheet.approve);
    const now = { notPriced: 0, setByOthers: [theirs('b', '90.00')] };
    changedMeanwhile(now, ['setByOthers']);
    await answer(approve.confirm);
    sent.mockResolvedValueOnce({ ok: false, error: 'connection_lost' });
    await answer(approve.confirm);
    expect(page()).toContain('Pump b, ₹90.00');
    expect(page()).toContain(en.errors.connection_lost);
    sent.mockResolvedValueOnce({ ok: true, data: {} });
    await answer(approve.confirm);
    expect(inputs().at(-1)).toEqual({ priceListId: 'list', seen: now });
  });

  it('approving: asked again later, it says nothing of the last time', async () => {
    await mount(<ApproveList {...list} from="1 January 2027" setByOthers={[]} />);
    await press(en.priceMaster.sheet.approve);
    changedMeanwhile({ notPriced: 0, setByOthers: [theirs('b', '90.00')] }, ['setByOthers']);
    await answer(approve.confirm);
    expect(page()).toContain(en.common.changed.heading);
    await answer(approve.keep);
    await press(en.priceMaster.sheet.approve);
    expect(page()).not.toContain(en.common.changed.heading);
  });

  it('withdrawing: says that the draft was approved', async () => {
    await mount(<SheetMore {...list} state="draft" />);
    // The menu's code comes as the focus reaches its button.
    await acted(() => {
      document.querySelector<HTMLElement>('button[aria-label]')?.focus();
    });
    await settled();
    await pressKey('Enter');
    await settled();
    const item = document.querySelector<HTMLElement>('[role="menuitem"]');
    if (item === null) throw new Error('the menu did not open');
    await click(item);
    await settled();
    changedMeanwhile({ state: 'scheduled' }, ['state']);
    await answer(en.priceMaster.sheet.withdrawQuestion.confirm);
    expect(page()).toContain(en.priceMaster.state.scheduled);
    sent.mockResolvedValueOnce({ ok: true, data: {} });
    await answer(en.priceMaster.sheet.withdrawQuestion.confirm);
    expect(inputs()).toEqual([
      { priceListId: 'list', seen: { state: 'draft' } },
      { priceListId: 'list', seen: { state: 'scheduled' } },
    ]);
  });
});
