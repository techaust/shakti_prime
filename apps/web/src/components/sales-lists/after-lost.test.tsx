// @vitest-environment jsdom
import type {
  DealerStandingRowDto,
  ItemDetailDto,
  KitDetailDto,
  PricesOnListsDto,
} from '@shakti/contracts';
import type * as Ui from '@shakti/ui';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { acted, button, choose, click, mount, select, settled, unmount } from '../../testing/mount';
import { CurveFormDialog } from '../catalogue/curve-form';
import { ItemForm } from '../catalogue/item-form';
import { KitForm } from '../catalogue/kit-form';
import { CreditFormDialog } from '../dealer-credit/credit-forms';
import { SetPriceButton } from '../pricing/set-price';

// The forms of Prices and items and of Dealer credit when the server saved and its answer was lost:
// the page reads again what stands there, and what is typed next is sent as a change of its own.

const { sent, stands, said, router } = vi.hoisted(() => ({
  sent: vi.fn<(input: unknown, key: unknown) => Promise<unknown>>(),
  /** What is read of the record afterwards. */
  stands: vi.fn<() => Promise<unknown>>(),
  /** The words that something is done. */
  said: vi.fn<(words: unknown) => void>(),
  router: { push: vi.fn(), refresh: vi.fn() },
}));
vi.mock('@shakti/ui', async (original) => {
  const ui = await original<typeof Ui>();
  return { ...ui, toast: Object.assign({}, ui.toast, { success: said }) };
});
vi.mock('../../actions/pricing', () => ({ setPrice: sent, readPriceSheet: stands }));
vi.mock('../../actions/dealer-credit', () => ({ readDealerStanding: stands }));
vi.mock('../../actions/orders', () => ({ setDealerTerms: sent, recordDealerOutstanding: sent }));
vi.mock('../../actions/catalogue', () => ({
  createItem: sent,
  updateItem: sent,
  createKit: sent,
  updateKit: sent,
  setPumpCurve: sent,
  getItem: stands,
  getKit: stands,
  listItems: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/price-master',
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => {
  sent.mockReset().mockRejectedValue(new TypeError('no signal'));
  stands.mockReset();
  said.mockClear();
  router.refresh.mockClear();
  // jsdom has none, and the form's page measures its header.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
});
afterEach(unmount);

function boxOf(selector: string): HTMLInputElement {
  const box = document.querySelector<HTMLInputElement>(selector);
  if (box === null) throw new Error(`no box ${selector}`);
  return box;
}
async function fill(name: string, value: string, box = boxOf(`input[name="${name}"]`)) {
  await acted(() => {
    Reflect.set(HTMLInputElement.prototype, 'value', value, box);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function send(submit: string) {
  await click(button(submit));
  await settled();
}
const keys = () => sent.mock.calls.map(([, key]) => key);
const asksBeforeLeaving = () => {
  const leaving = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(leaving);
  return leaving.defaultPrevented;
};

/** Sends one value twice and another once, each answer lost. */
async function sendTwiceThenAnother(name: string, submit: string) {
  await fill(name, '901');
  await send(submit);
  expect(sent).toHaveBeenCalledOnce();
  await send(submit);
  await fill(name, '902');
  await send(submit);
  const [first, second, third] = keys();
  expect(second).toBe(first);
  expect(third).not.toBe(first);
}

const LISTS = [
  { id: 'draft', state: 'draft', effectiveFrom: '2027-01-01' },
  { id: 'live', state: 'live', effectiveFrom: '2026-04-01' },
].map((l) => ({ ...l, tierCode: 'retail', tierName: 'Retail', entityId: null, price: '6460.00' }));
const setPrice = () =>
  mount(
    <SetPriceButton
      target={{ key: { itemId: 'cable' }, name: 'Cable', unit: 'metre' }}
      lists={LISTS as unknown as PricesOnListsDto['lists']}
      companies={{}}
    />,
  );

const DEALER = {
  entityId: 2,
  accountId: 'a',
  name: 'Pumps',
  creditLimit: '100.00',
  creditDays: 30,
} as unknown as DealerStandingRowDto;
const creditForm = (kind: 'terms' | 'dues', onMaybeSaved = vi.fn()) =>
  mount(
    <CreditFormDialog
      kind={kind}
      dealer={DEALER}
      company="Shakti Supreme"
      returnFocusTo={() => []}
      onClose={vi.fn()}
      onSaved={vi.fn()}
      onMaybeSaved={onMaybeSaved}
    />,
  );
const ITEM = {
  id: 'cable',
  sku: 'C-1',
  name: 'Old cable',
  category: 'other',
  hsn: '8544',
  unit: 'metre',
  specs: { made: 'copper', wound: 'twice' },
  isStocked: true,
  curve: [
    { flowLph: '0', headM: '90' },
    { flowLph: '6000', headM: '45.5' },
  ],
  updatedAt: '2026-12-24T05:00:00.000Z',
} as unknown as ItemDetailDto;
const KIT = {
  id: 'kit',
  sku: 'K-1',
  name: 'Old kit',
  isActive: true,
  updatedAt: '2026-12-24T05:00:00.000Z',
  components: [
    { itemId: 'pump', sku: 'P-1', name: 'Pump', unit: 'nos', qty: '1', itemActive: true },
  ],
} as unknown as KitDetailDto;

describe('the same sent again after a lost answer', () => {
  interface Form {
    open: () => Promise<void>;
    submit: string;
    /** What the server answered the first time, and gives again. */
    saved: object;
    /** What stands there: the same, and what another person set since. */
    same: object;
    other: object;
  }
  const dues = {
    outstanding: '901.00',
    asOf: '2026-12-24',
    oldestUnpaidInvoiceNo: null,
    oldestUnpaidInvoiceDate: null,
  };
  const FORMS: Record<string, Form> = {
    'Set a price': {
      open: async () => {
        await setPrice();
        await click(button(en.priceMaster.setPrice.button));
        await fill('price', '901');
      },
      submit: en.priceMaster.setPrice.submit,
      saved: { price: '901.00' },
      same: { items: [{ price: '901.00' }] },
      other: { items: [{ price: '950.00' }] },
    },
    'a dealer’s terms': {
      open: async () => {
        await creditForm('terms');
        await fill('creditLimit', '901');
      },
      submit: en.dealerCredit.terms.submit,
      saved: { creditLimit: '901.00', creditDays: 30 },
      same: { ...DEALER, creditLimit: '901.00' },
      other: { ...DEALER, creditLimit: '901.00', creditDays: 15 },
    },
    'a dealer’s dues': {
      open: async () => {
        await creditForm('dues');
        await fill('outstanding', '901');
        await fill('asOf', '24-12-2026', boxOf('#dealer-outstanding-as-of'));
      },
      submit: en.dealerCredit.outstanding.submit,
      saved: dues,
      same: { ...DEALER, ...dues },
      other: { ...DEALER, ...dues, outstanding: '950.00' },
    },
    'an item': {
      open: async () => {
        await mount(<ItemForm base="/price-master" item={ITEM} />);
        await fill('name', 'New cable');
      },
      submit: en.catalogue.itemForm.submit,
      saved: { ...ITEM, name: 'New cable' },
      // Saved again as it was, and its keys in another order, as the database gives them.
      same: {
        ...ITEM,
        name: 'New cable',
        specs: { wound: 'twice', made: 'copper' },
        updatedAt: '2026-12-24T06:00:00.000Z',
      },
      other: { ...ITEM, name: 'New cable', hsn: '8545' },
    },
    'a kit': {
      open: async () => {
        await mount(<KitForm base="/price-master" kit={KIT} />);
        await fill('name', 'New kit');
      },
      submit: en.catalogue.kitForm.submit,
      saved: { ...KIT, name: 'New kit' },
      same: { ...KIT, name: 'New kit' },
      other: { ...KIT, name: 'New kit', components: [{ ...KIT.components[0], qty: '2' }] },
    },
    'a pump’s curve': {
      open: async () => {
        await mount(
          <CurveFormDialog
            item={ITEM}
            returnFocusTo={() => []}
            onClose={vi.fn()}
            onSaved={vi.fn()}
          />,
        );
      },
      submit: en.catalogue.curveForm.submit,
      saved: ITEM,
      same: { ...ITEM, name: 'Named anew' },
      other: { ...ITEM, curve: [ITEM.curve[0], { flowLph: '6000', headM: '40' }] },
    },
  };

  it.each(Object.entries(FORMS))('%s is done once that is what stands', async (_, form) => {
    await form.open();
    await send(form.submit);
    sent.mockResolvedValue({ ok: true, data: form.saved });
    stands.mockResolvedValue({ ok: true, data: form.same });
    await send(form.submit);
    expect(keys()[1]).toBe(keys()[0]);
    expect(stands).toHaveBeenCalledOnce();
    expect(said).toHaveBeenCalledOnce();
  });

  it.each(Object.entries(FORMS))(
    '%s is not said to be done where another stands by now',
    async (_, form) => {
      await form.open();
      await send(form.submit);
      sent.mockResolvedValue({ ok: true, data: form.saved });
      stands.mockResolvedValue({ ok: true, data: form.other });
      await send(form.submit);
      expect(said).not.toHaveBeenCalled();
      expect(document.body.textContent).toContain(en.errors.conflict);
      // Pressed once more it is a change of its own, whose first answer says what was saved.
      await send(form.submit);
      expect(keys()[2]).not.toBe(keys()[1]);
      expect(stands).toHaveBeenCalledOnce();
      expect(said).toHaveBeenCalledOnce();
      expect(document.body.textContent).not.toContain(en.errors.conflict);
    },
  );

  it('is not said to be done while nobody can look', async () => {
    const form = FORMS['Set a price'];
    if (form === undefined) throw new Error('no form');
    await form.open();
    await send(form.submit);
    sent.mockResolvedValue({ ok: true, data: form.saved });
    stands.mockRejectedValue(new TypeError('no signal'));
    await send(form.submit);
    expect(said).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain(en.errors.connection_lost);
  });

  it('is done for dues of a day before the one that counts', async () => {
    const form = FORMS['a dealer’s dues'];
    if (form === undefined) throw new Error('no form');
    await form.open();
    await send(form.submit);
    sent.mockResolvedValue({ ok: true, data: { ...form.saved, asOf: '2026-12-20' } });
    stands.mockResolvedValue({ ok: true, data: form.other });
    await send(form.submit);
    expect(said).toHaveBeenCalledOnce();
  });
});

it('Set a price: the page is read again, and another price is a change of its own', async () => {
  await setPrice();
  await click(button(en.priceMaster.setPrice.button));
  await sendTwiceThenAnother('price', en.priceMaster.setPrice.submit);
  expect(router.refresh).toHaveBeenCalledTimes(3);
});

it('Set a price: says what changed on that list alone, keeps what was typed, and passes next', async () => {
  await setPrice();
  await click(button(en.priceMaster.setPrice.button));
  await fill('price', '901');
  const now = { state: 'live', price: '950.00' };
  sent.mockResolvedValueOnce({
    ok: false,
    error: 'price_list_not_draft',
    asRead: {
      changed: ['state', 'price'],
      by: { kind: 'person', name: 'Asha Rao' },
      at: '2026-12-24T05:30:00.000Z',
      now,
    },
  });
  const lists = () => {
    const found = document.querySelector('select');
    if (found === null) throw new Error('no lists to choose from');
    return found;
  };
  const choose = (list: string) =>
    acted(() => {
      lists().value = list;
      lists().dispatchEvent(new Event('change', { bubbles: true }));
    });
  const page = () => document.querySelector('[role="dialog"]')?.textContent ?? '';
  await send(en.priceMaster.setPrice.submit);
  expect(sent.mock.calls[0]?.[0]).toMatchObject({
    priceListId: 'draft',
    seen: { state: 'draft', price: '6460.00' },
  });
  expect(page()).toContain(en.common.changed.heading);
  expect(page()).toContain('Asha Rao');
  // The form's own words are of what the next press sends.
  expect(page()).toContain('It is ₹950.00 on this list now.');
  expect(page()).toContain(en.priceMaster.setPrice.means.live);
  expect(router.refresh).not.toHaveBeenCalled();
  await choose('live');
  expect(page()).not.toContain(en.common.changed.heading);
  expect(page()).toContain('It is ₹6,460.00 on this list now.');
  await choose('draft');
  sent.mockResolvedValue({ ok: true, data: { price: '901.00' } });
  await send(en.priceMaster.setPrice.submitLive);
  expect(sent.mock.calls[1]?.[0]).toMatchObject({
    priceListId: 'draft',
    price: '901.00',
    seen: now,
  });
  expect(said).toHaveBeenCalledOnce();
});

describe('Set a price, while the page behind it is read again', () => {
  const words = en.priceMaster.setPrice;
  const LIVE = { ...LISTS[1], id: 'live' };
  type Lists = PricesOnListsDto['lists'];
  /** The page of a pump on one list, which `router.refresh()` reads again with `then` as its price. */
  async function onList(state: 'draft' | 'live', then: string) {
    const list = { ...(state === 'draft' ? LISTS[0] : LIVE), price: '100.00' };
    function PricePage() {
      const [price, setPrice] = useState('100.00');
      router.refresh.mockImplementation(() => {
        setPrice(then);
      });
      return (
        <SetPriceButton
          target={{ key: { itemId: 'cable' }, name: 'Cable', unit: 'metre' }}
          lists={[{ ...list, price }] as unknown as Lists}
          companies={{}}
        />
      );
    }
    await mount(<PricePage />);
    await click(button(words.button));
    await fill('price', '90');
    const submit = state === 'draft' ? words.submit : words.submitLive;
    // The answer is lost, and the page is read again behind the form.
    await send(submit);
    expect(router.refresh).toHaveBeenCalledOnce();
    return submit;
  }
  afterEach(() => {
    router.refresh.mockReset();
  });
  const form = () => document.querySelector('[role="dialog"]')?.textContent ?? '';

  it.each(['draft', 'live'] as const)(
    'is held to what the form was opened with, on a list that is %s',
    async (state) => {
      const submit = await onList(state, '95.00');
      const now = { state, price: '95.00' };
      const by = { kind: 'person', name: 'Asha Rao' };
      sent.mockResolvedValueOnce({
        ok: false,
        error: 'changed_since_read',
        asRead: { changed: ['price'], by, at: '2026-12-24T05:30:00.000Z', now },
      });
      await send(submit);
      const [first, second] = sent.mock.calls;
      expect(first?.[0]).toMatchObject({ price: '90.00', seen: { state, price: '100.00' } });
      // The same press in every word, so the server takes the two for one.
      expect(second).toEqual(first);
      expect(form()).toContain('Asha Rao');
      expect(form()).toContain(`${words.price}What you read₹100.00Now₹95.00`);
      expect(said).not.toHaveBeenCalled();
      sent.mockResolvedValue({ ok: true, data: { price: '90.00' } });
      await send(submit);
      expect(sent.mock.calls[2]?.[0]).toMatchObject({ price: '90.00', seen: now });
      expect(sent.mock.calls[2]?.[1]).not.toBe(second?.[1]);
      expect(said).toHaveBeenCalledOnce();
    },
  );

  it.each(['draft', 'live'] as const)(
    'saves once what was saved though its answer was lost, on a list that is %s',
    async (state) => {
      const submit = await onList(state, '90.00');
      sent.mockResolvedValue({ ok: true, data: { price: '90.00' } });
      stands.mockResolvedValue({ ok: true, data: { items: [{ price: '90.00' }] } });
      await send(submit);
      expect(sent).toHaveBeenCalledTimes(2);
      expect(sent.mock.calls[1]).toEqual(sent.mock.calls[0]);
      expect(said).toHaveBeenCalledOnce();
      expect(document.querySelector('[role="dialog"]')).toBeNull();
    },
  );
});

it('Set a price: what was told of one list is not said of another that reads the same', async () => {
  const [draft] = LISTS;
  await mount(
    <SetPriceButton
      target={{ key: { itemId: 'cable' }, name: 'Cable', unit: 'metre' }}
      lists={[draft, { ...draft, id: 'later' }] as unknown as PricesOnListsDto['lists']}
      companies={{}}
    />,
  );
  await click(button(en.priceMaster.setPrice.button));
  await fill('price', '901');
  sent.mockResolvedValueOnce({
    ok: false,
    error: 'changed_since_read',
    asRead: {
      changed: ['price'],
      by: { kind: 'person', name: 'Asha Rao' },
      at: '2026-12-24T05:30:00.000Z',
      now: { state: 'draft', price: '950.00' },
    },
  });
  await send(en.priceMaster.setPrice.submit);
  const page = () => document.querySelector('[role="dialog"]')?.textContent ?? '';
  expect(page()).toContain('Asha Rao');
  await choose(select('set-price-list'), 'later');
  expect(page()).not.toContain('Asha Rao');
  sent.mockResolvedValueOnce({ ok: true, data: { price: '901.00' } });
  await send(en.priceMaster.setPrice.submit);
  expect(sent.mock.calls[1]?.[0]).toMatchObject({
    priceListId: 'later',
    seen: { state: 'draft', price: '6460.00' },
  });
});

it('Set a price: the page is read again as the form closes, once it was told of a change', async () => {
  const words = en.priceMaster.setPrice;
  await setPrice();
  await click(button(words.button));
  await click(button(en.common.cancel));
  expect(router.refresh).not.toHaveBeenCalled();
  await click(button(words.button));
  await fill('price', '901');
  sent.mockResolvedValueOnce({ ok: false, error: 'price_list_closed' });
  await send(words.submit);
  expect(router.refresh).not.toHaveBeenCalled();
  await click(button(en.common.cancel));
  expect(router.refresh).toHaveBeenCalledOnce();
});

it.each([
  ['terms', 'creditLimit', en.dealerCredit.terms.submit],
  ['dues', 'outstanding', en.dealerCredit.outstanding.submit],
] as const)('Dealer credit, %s: the figures behind the form are read again', async (...form) => {
  const [kind, name, submit] = form;
  const onMaybeSaved = vi.fn();
  await creditForm(kind, onMaybeSaved);
  if (kind === 'dues') await fill('asOf', '24-12-2026', boxOf('#dealer-outstanding-as-of'));
  await sendTwiceThenAnother(name, submit);
  expect(onMaybeSaved).toHaveBeenCalledTimes(3);
});

it('an item’s details: the old name typed back over a lost change is not taken for saved', async () => {
  await mount(<ItemForm base="/price-master" item={ITEM} />);
  const save = en.catalogue.itemForm.submit;
  await fill('name', 'New cable');
  await send(save);
  expect(sent).toHaveBeenCalledOnce();
  expect(router.refresh).toHaveBeenCalledOnce();
  await fill('name', 'Old cable');
  expect(asksBeforeLeaving()).toBe(true);
  sent.mockResolvedValue({ ok: true, data: ITEM });
  await send(save);
  expect(keys()[1]).not.toBe(keys()[0]);
  expect(sent.mock.calls[1]?.[0]).toMatchObject({ name: 'Old cable' });
});
