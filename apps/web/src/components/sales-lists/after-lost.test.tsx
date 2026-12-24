// @vitest-environment jsdom
import type { DealerStandingRowDto, ItemDetailDto, PricesOnListsDto } from '@shakti/contracts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { acted, button, click, mount, settled, unmount } from '../../testing/mount';
import { ItemForm } from '../catalogue/item-form';
import { CreditFormDialog } from '../dealer-credit/credit-forms';
import { SetPriceButton } from '../pricing/set-price';

// The forms of Prices and items and of Dealer credit when the server saved and its answer was lost:
// the page reads again what stands there, and what is typed next is sent as a change of its own.

const { sent, router } = vi.hoisted(() => ({
  sent: vi.fn<(input: unknown, key: unknown) => Promise<unknown>>(),
  router: { push: vi.fn(), refresh: vi.fn() },
}));
vi.mock('../../actions/pricing', () => ({ setPrice: sent }));
vi.mock('../../actions/orders', () => ({ setDealerTerms: sent, recordDealerOutstanding: sent }));
vi.mock('../../actions/catalogue', () => ({ createItem: sent, updateItem: sent }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/price-master',
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => {
  sent.mockReset().mockRejectedValue(new TypeError('no signal'));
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

it('Set a price: the page is read again, and another price is a change of its own', async () => {
  await setPrice();
  await click(button(en.priceMaster.setPrice.button));
  await sendTwiceThenAnother('price', en.priceMaster.setPrice.submit);
  expect(router.refresh).toHaveBeenCalledTimes(3);
});

it('Set a price: says that a draft was meant, and nothing of a list in use', async () => {
  await setPrice();
  await click(button(en.priceMaster.setPrice.button));
  await fill('price', '901');
  await send(en.priceMaster.setPrice.submit);
  expect(sent.mock.calls[0]?.[0]).toMatchObject({ priceListId: 'draft', draftOnly: true });
  await acted(() => {
    const lists = document.querySelector('select');
    if (lists === null) throw new Error('no lists to choose from');
    lists.value = 'live';
    lists.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await send(en.priceMaster.setPrice.submitLive);
  expect(sent.mock.calls[1]?.[0]).toMatchObject({ priceListId: 'live' });
  expect(sent.mock.calls[1]?.[0]).not.toHaveProperty('draftOnly');
});

it.each([
  ['terms', 'creditLimit', en.dealerCredit.terms.submit],
  ['dues', 'outstanding', en.dealerCredit.outstanding.submit],
] as const)('Dealer credit, %s: the figures behind the form are read again', async (...form) => {
  const [kind, name, submit] = form;
  const onMaybeSaved = vi.fn();
  await mount(
    <CreditFormDialog
      kind={kind}
      dealer={
        {
          entityId: 2,
          accountId: 'a',
          name: 'Pumps',
          creditLimit: '100.00',
          creditDays: 30,
        } as unknown as DealerStandingRowDto
      }
      company="Shakti Supreme"
      returnFocusTo={() => []}
      onClose={vi.fn()}
      onSaved={vi.fn()}
      onMaybeSaved={onMaybeSaved}
    />,
  );
  if (kind === 'dues') await fill('asOf', '24-12-2026', boxOf('#dealer-outstanding-as-of'));
  await sendTwiceThenAnother(name, submit);
  expect(onMaybeSaved).toHaveBeenCalledTimes(3);
});

it('an item’s details: the old name typed back over a lost change is not taken for saved', async () => {
  const item = {
    id: 'cable',
    sku: 'C-1',
    name: 'Old cable',
    category: 'other',
    hsn: '8544',
    unit: 'metre',
    specs: {},
    isStocked: true,
  } as unknown as ItemDetailDto;
  await mount(<ItemForm base="/price-master" item={item} />);
  const save = en.catalogue.itemForm.submit;
  await fill('name', 'New cable');
  await send(save);
  expect(sent).toHaveBeenCalledOnce();
  expect(router.refresh).toHaveBeenCalledOnce();
  await fill('name', 'Old cable');
  expect(asksBeforeLeaving()).toBe(true);
  sent.mockResolvedValue({ ok: true, data: item });
  await send(save);
  expect(keys()[1]).not.toBe(keys()[0]);
  expect(sent.mock.calls[1]?.[0]).toMatchObject({ name: 'Old cable' });
});
