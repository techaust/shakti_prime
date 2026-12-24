// @vitest-environment jsdom
import type { PriceSheetDto, PriceSheetRowDto } from '@shakti/contracts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ActionResult } from '../../actions/result';
import {
  acted,
  button,
  click,
  heldAction,
  mount,
  press,
  settled,
  unmount,
} from '../../testing/mount';
import { PriceSheet, SheetTabs, TypedPricesHolder } from './price-sheet';

// The prices of a draft typed down in a page of their own (jsdom), with the server's answers given
// by hand: what a person sees and sends when one is refused, lost or slow.

const { actions } = vi.hoisted(() => ({
  actions: {} as Record<'setPrice' | 'readPriceSheet', (...sent: unknown[]) => Promise<unknown>>,
}));
vi.mock('../../actions/pricing', () => ({
  setPrice: (...sent: unknown[]) => actions.setPrice(...sent),
  readPriceSheet: (...sent: unknown[]) => actions.readPriceSheet(...sent),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/price-master/lists/a',
  useSearchParams: () => new URLSearchParams(),
}));

const words = en.priceMaster.sheet;
const LIST = '01990000-0000-7000-8000-000000000001';
const row = (n: number, price: string | null): PriceSheetRowDto => ({
  kind: 'item',
  id: `01990000-0000-7000-8000-00000000010${String(n)}`,
  sku: `P-${String(n)}`,
  name: `Pump ${String(n)}`,
  unit: 'nos',
  today: '100.00',
  price,
  change: null,
});
const rows = [row(1, null), row(2, '200.00'), row(3, null)] as const;
const sheet = (
  items: readonly PriceSheetRowDto[],
  counts = { not_priced: 2, changed: 1, all: 3 },
) => ({ items: [...items], nextCursor: null, counts }) as unknown as PriceSheetDto;

let save: ReturnType<typeof heldAction<ActionResult<unknown>>>;
let read: ReturnType<typeof heldAction<ActionResult<unknown>>>;

beforeEach(async () => {
  save = heldAction<ActionResult<unknown>>();
  read = heldAction<ActionResult<unknown>>();
  actions.setPrice = save.action;
  actions.readPriceSheet = read.action;
  // jsdom lays nothing out: a box counts as in sight when it is in the table.
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
    configurable: true,
    get(this: HTMLElement) {
      return this.closest('table');
    },
  });
  await mount(
    <TypedPricesHolder priceListId={LIST} counts={sheet(rows).counts} asked={{}}>
      <SheetTabs priceListId={LIST} open="not_priced" params={{}} />
      <PriceSheet
        first={sheet(rows)}
        input={{ priceListId: LIST, view: 'not_priced' }}
        typing
        listName="Retail"
      />
    </TypedPricesHolder>,
  );
});
afterEach(unmount);

const table = () => {
  const found = document.querySelector('table');
  if (found === null) throw new Error('no table is shown');
  return found;
};
const box = (n: number) => {
  const name = `New price of Pump ${String(n)}`;
  const found = [...table().querySelectorAll('input')].find((b) => b.ariaLabel === name);
  if (found === undefined) throw new Error(`no box "${name}"`);
  return found;
};
const rowOf = (n: number) => box(n).closest('tr')?.textContent;

async function type(n: number, value: string) {
  await acted(() => {
    box(n).focus();
    // Past React's own setter, as a keyboard writes, so that React hears of it.
    Reflect.set(HTMLInputElement.prototype, 'value', value, box(n));
    box(n).dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const saved = (price: string) => ({ ok: true, data: { price } }) as ActionResult<unknown>;

it('saves a price on Enter, goes to the box under it, and shows the server’s change', async () => {
  await type(1, '₹1,250');
  await press('Enter');
  expect(document.activeElement).toBe(box(2));
  expect(save.action).toHaveBeenCalledExactlyOnceWith(
    { priceListId: LIST, itemId: rows[0].id, price: '1250.00' },
    expect.any(String),
  );
  await save.answer(0, saved('1250.00'));
  expect(rowOf(1)).toContain(words.saved);
  // The row alone is read again, with the counts of the views.
  expect(read.action).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ rowId: rows[0].id, view: 'all' }),
  );
  await read.answer(0, {
    ok: true,
    data: sheet([{ ...rows[0], price: '1250.00', change: '1150.00' }], {
      not_priced: 1,
      changed: 2,
      all: 3,
    }),
  });
  expect(rowOf(1)).toContain('₹1,150.00 more');
  expect(document.querySelector('nav')?.textContent).toBe('Not priced 1Changed 2All 3');
  // It stays where it was typed, although it has a price now.
  expect(table().querySelectorAll('[data-price-box]')).toHaveLength(3);
});

it('sends nothing for a box that was only passed, or holds the same price', async () => {
  await acted(() => {
    box(1).focus();
  });
  await press('Enter');
  await type(2, '200');
  await press('Enter');
  expect(save.action).not.toHaveBeenCalled();
});

it('puts back what was there on Escape', async () => {
  await type(2, '999');
  await press('Escape');
  expect(box(2).value).toBe('200');
  await press('Enter');
  expect(save.action).not.toHaveBeenCalled();
});

it('says what is wrong with what is no price, and keeps it to be mended', async () => {
  await type(1, 'forty');
  await press('Enter');
  expect(box(1).value).toBe('forty');
  expect(box(1).getAttribute('aria-invalid')).toBe('true');
  expect(rowOf(1)).toContain(words.wrong);
  expect(save.action).not.toHaveBeenCalled();
});

it('gives an emptied box its price back, and says why', async () => {
  await type(2, '');
  await press('Enter');
  expect(box(2).value).toBe('200');
  expect(rowOf(2)).toContain(words.emptied);
  expect(save.action).not.toHaveBeenCalled();
});

it('keeps a refused price in its box while the others are saved', async () => {
  await type(1, '10');
  await press('Enter');
  await type(3, '30');
  await press('Enter');
  await save.answer(0, { ok: false, error: 'price_list_closed' });
  await save.answer(1, saved('30.00'));
  expect(box(1).value).toBe('10');
  expect(rowOf(1)).toContain(en.errors.price_list_closed);
  expect(rowOf(3)).toContain(words.saved);
});

it('tries a lost price again with the same key, so that it is saved once', async () => {
  actions.setPrice = vi.fn(() => Promise.reject(new Error('the connection dropped')));
  await type(1, '10');
  await press('Enter');
  await settled();
  expect(rowOf(1)).toContain(en.errors.internal);
  const firstKey = vi.mocked(actions.setPrice).mock.calls[0]?.[1];
  expect(firstKey).toEqual(expect.any(String));
  actions.setPrice = save.action;
  await click(button(words.tryAgain, table()));
  expect(save.action).toHaveBeenCalledOnce();
  expect(save.action.mock.calls[0]?.[1]).toBe(firstKey);
});

it('keeps what was typed over a price while that one was being saved', async () => {
  await type(1, '10');
  await press('Enter');
  await type(1, '12');
  await save.answer(0, saved('10.00'));
  expect(box(1).value).toBe('12');
  await press('Enter');
  expect(save.action.mock.calls[1]?.[0]).toMatchObject({ price: '12.00' });
});

it('reads out a run of saved prices once', async () => {
  const said = () => [...document.querySelectorAll('[role="status"]')].map((s) => s.textContent);
  await type(1, '10');
  await press('Enter');
  await type(2, '20');
  await press('Enter');
  await save.answer(0, saved('10.00'));
  await save.answer(1, saved('20.00'));
  expect(said().join('')).toBe('');
  await vi.waitFor(() => {
    expect(said()).toContain('2 prices saved');
  }, 3000);
});
