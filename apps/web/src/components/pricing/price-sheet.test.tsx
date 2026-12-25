// @vitest-environment jsdom
import type {
  AsReadChange,
  PriceSheetDto,
  PriceSheetRowDto,
  SetPriceInput,
} from '@shakti/contracts';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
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
import { PriceSheet, SheetNotice, SheetTabs, TypedPricesHolder } from './price-sheet';
import { ApproveList } from './sheet-actions';

// The prices of a draft typed down in a page of their own (jsdom), with the server's answers given
// by hand: what a person sees and sends when one is refused, lost or slow.

const { actions, router } = vi.hoisted(() => ({
  actions: {} as Record<
    'setPrice' | 'readPriceSheet' | 'approvePriceList',
    (...sent: unknown[]) => Promise<unknown>
  >,
  router: { push: vi.fn(), refresh: vi.fn() },
}));
vi.mock('../../actions/pricing', () => ({
  setPrice: (...sent: unknown[]) => actions.setPrice(...sent),
  readPriceSheet: (...sent: unknown[]) => actions.readPriceSheet(...sent),
  approvePriceList: (...sent: unknown[]) => actions.approvePriceList(...sent),
  archivePriceList: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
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
  list: object = { state: 'draft', effectiveFrom: '2027-01-01', approvedAt: null },
  approvedByName: string | null = null,
) =>
  ({
    items: [...items],
    nextCursor: null,
    counts,
    list,
    approvedByName,
  }) as unknown as PriceSheetDto;

let save: ReturnType<typeof heldAction<ActionResult<unknown>>>;
let read: ReturnType<typeof heldAction<ActionResult<unknown>>>;

beforeEach(async () => {
  save = heldAction<ActionResult<unknown>>();
  read = heldAction<ActionResult<unknown>>();
  actions.setPrice = save.action;
  actions.readPriceSheet = read.action;
  router.refresh.mockClear();
  router.push.mockClear();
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
      <ApproveList priceListId={LIST} listName="Retail" from="01-01-2027" setByOthers={[]} />
      <SheetNotice>{null}</SheetNotice>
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
    {
      priceListId: LIST,
      itemId: rows[0].id,
      price: '1250.00',
      seen: { state: 'draft', price: null },
    },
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
  // Nothing is said before the row has been read: it holds no price yet.
  expect(rowOf(1)).toContain(words.saving);
  await read.answer(0, { ok: true, data: sheet([rows[0]]) });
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
  await read.answer(0, { ok: true, data: sheet([{ ...rows[0], price: '10.00' }]) });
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

it('keeps the counts of the search shown when a price typed under another is answered', async () => {
  let show: (page: { counts: PriceSheetDto['counts']; asked: { q?: string } }) => void = vi.fn();
  function Page() {
    const [page, setPage] = useState<{ counts: PriceSheetDto['counts']; asked: { q?: string } }>({
      counts: { not_priced: 1, changed: 0, all: 1 },
      asked: { q: 'pump 1' },
    });
    useEffect(() => {
      show = setPage;
    }, []);
    return (
      <TypedPricesHolder priceListId={LIST} {...page}>
        <SheetTabs priceListId={LIST} open="not_priced" params={{}} />
        <PriceSheet first={sheet(rows)} input={{ priceListId: LIST }} typing listName="Retail" />
      </TypedPricesHolder>
    );
  }
  const tabs = () => document.querySelector('nav')?.textContent;
  const counted = (not_priced: number, changed: number, all: number) =>
    ({ ok: true, data: sheet([rows[0]], { not_priced, changed, all }) }) as const;
  await unmount();
  await mount(<Page />);
  await type(1, '10');
  await press('Enter');
  await save.answer(0, saved('10.00'));
  // The search is taken away while its row is read again.
  await acted(() => {
    show({ counts: { not_priced: 96, changed: 19, all: 119 }, asked: {} });
  });
  expect(tabs()).toBe('Not priced 96Changed 19All 119');
  await read.answer(0, counted(0, 1, 1));
  expect(tabs()).toBe('Not priced 96Changed 19All 119');
  expect(read.action.mock.calls.map(([asked]) => (asked as { q?: string }).q)).toEqual([
    'pump 1',
    undefined,
  ]);
  await read.answer(1, counted(95, 20, 119));
  expect(tabs()).toBe('Not priced 95Changed 20All 119');
});

/**
 * A server that keeps what it is sent, by its key as the real one does, and may lose the way: the
 * price is stored and its answer never comes, or nothing comes at all.
 */
describe('against what the database holds', () => {
  let stored: Record<string, string | null>;
  let list: { state: string; effectiveFrom: string; approvedAt: string | null };
  let answered: Map<string, string>;
  let loses: 'nothing' | 'the answer' | 'the way';
  let readsLost: boolean;
  /** Whom a refusal names. */
  let by: AsReadChange['by'];
  /** How far the page's clock is ahead: a person takes a moment to read what a box says. */
  let ahead: number;
  let clock: MockInstance<() => number>;
  const aSecondLater = () => {
    ahead += 1000;
  };

  beforeEach(() => {
    ahead = 0;
    const now = performance.now.bind(performance);
    clock = vi.spyOn(performance, 'now').mockImplementation(() => now() + ahead);
    stored = Object.fromEntries(rows.map((r) => [r.id, r.price]));
    list = { state: 'draft', effectiveFrom: '2027-01-01', approvedAt: null };
    answered = new Map();
    loses = 'nothing';
    readsLost = false;
    by = { kind: 'person', name: 'Asha Rao' };
    actions.setPrice = vi.fn((input: unknown, key: unknown) => {
      const { itemId = '', price, seen } = input as SetPriceInput;
      if (loses === 'the way') return Promise.reject(new TypeError('no signal'));
      if (!answered.has(String(key))) {
        if (list.state !== seen.state) {
          return Promise.resolve({ ok: false, error: 'price_list_not_draft' });
        }
        const now = { state: list.state, price: stored[itemId] ?? null };
        if (now.price !== seen.price) {
          const asRead = { changed: ['price'], by, at: '2026-12-24T05:30:00.000Z', now };
          return Promise.resolve({ ok: false, error: 'changed_since_read', asRead });
        }
        stored[itemId] = price;
        answered.set(String(key), price);
      }
      return loses === 'the answer'
        ? Promise.reject(new TypeError('no signal'))
        : Promise.resolve(saved(answered.get(String(key)) ?? ''));
    });
    actions.readPriceSheet = vi.fn((input: unknown) => {
      if (readsLost) return Promise.reject(new TypeError('no signal'));
      const { rowId } = input as { rowId?: string };
      const items = rows
        .filter((r) => rowId === undefined || r.id === rowId)
        .map((r) => ({ ...r, price: stored[r.id] ?? null }));
      const data = sheet(items, undefined, list, list.approvedAt === null ? null : 'Asha Rao');
      return Promise.resolve({ ok: true, data });
    });
  });

  afterEach(() => {
    clock.mockRestore();
  });

  async function enter(n: number, value: string) {
    await type(n, value);
    await press('Enter');
    await settled();
  }
  const inDatabase = (n: 1 | 2 | 3) => stored[rows[n - 1]?.id ?? ''];
  const failed = (n: number) => box(n).getAttribute('aria-invalid') === 'true';
  const asksBeforeLeaving = () => {
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    return leaving.defaultPrevented;
  };

  it('says Saved after a lost answer once it has seen the price there', async () => {
    loses = 'the answer';
    await enter(2, '777');
    expect(inDatabase(2)).toBe('777.00');
    expect(rowOf(2)).toContain(words.saved);
    expect(failed(2)).toBe(false);
  });

  it('sends the old price typed back over one whose answer was lost', async () => {
    loses = 'the answer';
    readsLost = true;
    await enter(2, '777');
    expect([inDatabase(2), failed(2), asksBeforeLeaving()]).toEqual(['777.00', true, true]);
    loses = 'nothing';
    readsLost = false;
    await enter(2, '200');
    expect(inDatabase(2)).toBe('200.00');
    expect([box(2).value, failed(2)]).toEqual(['200', false]);
  });

  it('puts back on Escape what the database holds, and nothing while it cannot be asked', async () => {
    loses = 'the answer';
    readsLost = true;
    await enter(2, '888');
    await acted(() => {
      box(2).focus();
    });
    await press('Escape');
    await settled();
    expect([box(2).value, failed(2), asksBeforeLeaving()]).toEqual(['888', true, true]);
    readsLost = false;
    await press('Escape');
    await settled();
    expect(inDatabase(2)).toBe('888.00');
    expect([box(2).value, failed(2), asksBeforeLeaving()]).toEqual(['888', false, false]);
  });

  it('asks before leaving while it finds out what a lost price became', async () => {
    loses = 'the answer';
    readsLost = true;
    await enter(2, '888');
    actions.readPriceSheet = read.action;
    await acted(() => {
      box(2).focus();
    });
    await press('Escape');
    expect(read.action).toHaveBeenCalledOnce();
    expect([rowOf(2)?.includes(words.checking), asksBeforeLeaving()]).toEqual([true, true]);
  });

  it('never says Saved over another price: 901 lost, 902, then 901 again', async () => {
    loses = 'the answer';
    readsLost = true;
    await enter(1, '901');
    loses = 'nothing';
    readsLost = false;
    await enter(1, '902');
    expect(inDatabase(1)).toBe('902.00');
    await enter(1, '901');
    expect(rowOf(1)).toContain(words.saved);
    expect(inDatabase(1)).toBe('901.00');
    expect(box(1).value).toBe('901');
  });

  it('says a price is not saved where another stands when a lost one is tried again', async () => {
    loses = 'the answer';
    readsLost = true;
    await enter(1, '901');
    // Somebody else sets the price meanwhile.
    stored[rows[0].id] = '950.00';
    loses = 'nothing';
    readsLost = false;
    await click(button(words.tryAgain, table()));
    await settled();
    expect(rowOf(1)).not.toContain(words.saved);
    expect(rowOf(1)).toContain('It was changed from ₹901.00 to ₹950.00 while you had it open.');
    expect(failed(1)).toBe(true);
    await click(button(words.tryAgain, table()));
    await settled();
    expect(rowOf(1)).toContain(words.saved);
    expect(inDatabase(1)).toBe('901.00');
  });

  it('says who set another price meanwhile, keeps what was typed, and saves it when tried again', async () => {
    await type(2, '777');
    stored[rows[1].id] = '950.00';
    await press('Enter');
    await settled();
    expect(inDatabase(2)).toBe('950.00');
    expect([box(2).value, failed(2), asksBeforeLeaving()]).toEqual(['777', true, true]);
    expect(rowOf(2)).toContain(
      'Asha Rao changed it from ₹200.00 to ₹950.00 while you had it open. Yours is not saved.',
    );
    await click(button(words.tryAgain, table()));
    await settled();
    expect(inDatabase(2)).toBe('777.00');
    expect(rowOf(2)).toContain(words.saved);
  });

  it('writes over a price it was told of on Enter alone, never by leaving the box', async () => {
    await type(2, '777');
    stored[rows[1].id] = '950.00';
    await press('Enter');
    await settled();
    await acted(() => {
      box(2).focus();
    });
    await acted(() => {
      box(1).focus();
    });
    await settled();
    expect([inDatabase(2), box(2).value, failed(2)]).toEqual(['950.00', '777', true]);
    await acted(() => {
      box(2).focus();
    });
    aSecondLater();
    await press('Enter');
    await settled();
    expect(inDatabase(2)).toBe('777.00');
  });

  describe('told of another price in the last box, which Enter does not leave', () => {
    beforeEach(async () => {
      await type(3, '90');
      stored[rows[2].id] = '95.00';
      await press('Enter');
      await settled();
      expect(document.activeElement).toBe(box(3));
      expect(rowOf(3)).toContain('Asha Rao set it to ₹95.00 while you had it open.');
    });
    const stands = () => [inDatabase(3), box(3).value, failed(3)];
    const kept = ['95.00', '90', true];

    it('takes no second Enter for an answer in its first second', async () => {
      await press('Enter');
      ahead += 900;
      await press('Enter');
      await settled();
      expect(stands()).toEqual(kept);
      expect(actions.setPrice).toHaveBeenCalledOnce();
      ahead += 100;
      await press('Enter');
      await settled();
      expect(inDatabase(3)).toBe('90.00');
      expect(rowOf(3)).toContain(words.saved);
    });

    it('takes no Enter that is held down, however long', async () => {
      for (let n = 0; n < 3; n += 1) {
        aSecondLater();
        await press('Enter', true);
      }
      await settled();
      expect(stands()).toEqual(kept);
      expect(actions.setPrice).toHaveBeenCalledOnce();
    });

    it('says it again when typing on took the words away at once', async () => {
      await enter(3, '905');
      expect(stands()).toEqual(['95.00', '905', true]);
      expect(rowOf(3)).toContain('Asha Rao set it to ₹95.00 while you had it open.');
      // Read, and another typed: that is the answer.
      aSecondLater();
      await enter(3, '96');
      expect(inDatabase(3)).toBe('96.00');
    });

    it('saves at once on Try again, but not on the second of a double click', async () => {
      await acted(() => {
        button(words.tryAgain, table()).dispatchEvent(
          new MouseEvent('click', { bubbles: true, detail: 2 }),
        );
      });
      await settled();
      expect(stands()).toEqual(kept);
      await click(button(words.tryAgain, table()));
      await settled();
      expect(inDatabase(3)).toBe('90.00');
    });
  });

  it('an Enter held down saves the one price, and goes no further than the next box', async () => {
    await type(1, '10');
    await press('Enter');
    await press('Enter', true);
    await press('Enter', true);
    await settled();
    expect(inDatabase(1)).toBe('10.00');
    expect(document.activeElement).toBe(box(2));
  });

  it('sends a lost price again as it first went, though the box was put back meanwhile', async () => {
    loses = 'the answer';
    readsLost = true;
    await enter(2, '777');
    loses = 'nothing';
    readsLost = false;
    await acted(() => {
      box(2).focus();
    });
    await press('Escape');
    await settled();
    expect(box(2).value).toBe('777');
    await type(2, '77');
    await enter(2, '777');
    const [first, second, ...more] = vi.mocked(actions.setPrice).mock.calls;
    expect(first?.[0]).toMatchObject({ seen: { state: 'draft', price: '200.00' } });
    expect(second).toEqual(first);
    expect(more).toEqual([]);
    expect(rowOf(2)).toContain(words.saved);
  });

  it('asks anew of a price set while another was typed over the one being saved', async () => {
    const real = actions.setPrice;
    actions.setPrice = save.action;
    await type(2, '777');
    await press('Enter');
    await type(2, '778');
    stored[rows[1].id] = '950.00';
    const now = { state: 'draft', price: '950.00' };
    await save.answer(0, {
      ok: false,
      error: 'changed_since_read',
      asRead: { changed: ['price'], by, at: null, now },
    });
    actions.setPrice = real;
    await settled();
    await press('Enter');
    await settled();
    expect(inDatabase(2)).toBe('950.00');
    expect(rowOf(2)).toContain('Asha Rao changed it from ₹200.00 to ₹950.00');
  });

  it('says it of a first price, of one’s own on another page, and shows it on Escape', async () => {
    stored[rows[0].id] = '50.00';
    await enter(1, '10');
    expect(rowOf(1)).toContain('Asha Rao set it to ₹50.00 while you had it open.');
    by = { kind: 'self' };
    stored[rows[0].id] = '60.00';
    aSecondLater();
    await enter(1, '11');
    expect(rowOf(1)).toContain('You changed it from ₹50.00 to ₹60.00 on another page.');
    await acted(() => {
      box(1).focus();
    });
    await press('Escape');
    expect([box(1).value, failed(1), inDatabase(1)]).toEqual(['60', false, '60.00']);
  });

  it('is content where the price set meanwhile is the one typed', async () => {
    stored[rows[0].id] = '10.00';
    await enter(1, '10');
    expect(rowOf(1)).toContain(words.saved);
  });

  it('asks before leaving while a price is being saved, and after it failed', async () => {
    actions.setPrice = save.action;
    await enter(1, '10');
    expect(rowOf(1)).toContain(words.saving);
    expect(asksBeforeLeaving()).toBe(true);
    await save.answer(0, { ok: false, error: 'price_item_missing' });
    expect(failed(1)).toBe(true);
    expect(asksBeforeLeaving()).toBe(true);
    await acted(() => {
      box(1).focus();
    });
    await press('Escape');
    expect(asksBeforeLeaving()).toBe(false);
  });

  describe('another page chosen while a price is being saved', () => {
    const question = () => document.querySelector('[role="dialog"], [role="alertdialog"]');
    const leave = async () => {
      actions.setPrice = save.action;
      await enter(1, '10');
      const link = [...document.querySelectorAll('a')].find((a) =>
        a.textContent.includes('Changed'),
      );
      if (link === undefined) throw new Error('no view "Changed"');
      await click(link);
      await settled();
    };

    it('opens once the price is saved, and nothing is asked', async () => {
      await leave();
      expect(question()).toBeNull();
      expect(router.push).not.toHaveBeenCalled();
      await save.answer(0, saved('10.00'));
      await settled();
      expect(router.push).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('view=changed'));
      expect(question()).toBeNull();
    });

    it('is asked about when the price is refused', async () => {
      await leave();
      await save.answer(0, { ok: false, error: 'price_item_missing' });
      await settled();
      expect(router.push).not.toHaveBeenCalled();
      expect(question()?.textContent).toContain(en.unsaved.title);
    });

    it('is asked about when the save takes long, and opens by itself if it ends well', async () => {
      await leave();
      await vi.waitFor(() => {
        expect(question()?.textContent).toContain(en.unsaved.title);
      }, 3000);
      await save.answer(0, saved('10.00'));
      await settled();
      expect(router.push).toHaveBeenCalledOnce();
      expect(question()).toBeNull();
    });

    it('stays when the list was approved meanwhile, to say what was not saved', async () => {
      await leave();
      list = { state: 'live', effectiveFrom: '2026-12-24', approvedAt: '2026-12-24T05:30:00Z' };
      await save.answer(0, { ok: false, error: 'price_list_not_draft' });
      await settled();
      expect(router.push).not.toHaveBeenCalled();
      expect(document.body.textContent).toContain('Asha Rao approved this list');
    });
  });

  it('sends a price typed over one being saved after it, never beside it', async () => {
    actions.setPrice = save.action;
    await enter(1, '10');
    await enter(1, '12');
    expect(save.action).toHaveBeenCalledOnce();
    await save.answer(0, saved('10.00'));
    await settled();
    expect(save.action.mock.calls[1]?.[0]).toMatchObject({ price: '12.00' });
  });

  it('stops the typing once the list is approved, says by whom and what was not saved', async () => {
    await enter(1, '10');
    list = { state: 'live', effectiveFrom: '2026-12-24', approvedAt: '2026-12-24T05:30:00Z' };
    await enter(3, '5');
    expect(inDatabase(3)).toBeNull();
    expect(document.querySelectorAll('[data-price-box]')).toHaveLength(0);
    const page = document.body.textContent;
    expect(page).toContain('Asha Rao approved this list');
    expect(page).toContain('Pump 3');
    expect(router.refresh).toHaveBeenCalled();
    expect(asksBeforeLeaving()).toBe(false);
  });

  describe('Approve', () => {
    const question = () => document.querySelector('[role="alertdialog"]');
    const approve = () => click(button(words.approve));

    it('refuses while a price is not saved', async () => {
      await enter(1, 'forty');
      await approve();
      await settled();
      expect(question()).toBeNull();
    });

    it('waits for a price being saved, and refuses when that fails', async () => {
      actions.setPrice = save.action;
      await enter(1, '10');
      await approve();
      await settled();
      expect(question()).toBeNull();
      await save.answer(0, { ok: false, error: 'price_item_missing' });
      await settled();
      expect(question()).toBeNull();
    });

    it('asks once what was being saved is saved', async () => {
      actions.setPrice = save.action;
      await enter(1, '10');
      await approve();
      await save.answer(0, saved('10.00'));
      await settled();
      expect(question()).not.toBeNull();
    });

    it('looks once more as the question is answered, and approves over nothing unsaved', async () => {
      const sent = vi.fn(() => Promise.resolve({ ok: true, data: {} }));
      actions.approvePriceList = sent;
      await approve();
      await settled();
      const confirm = () => {
        const last = question()?.querySelector<HTMLButtonElement>('button[type="submit"]');
        if (!last) throw new Error('nothing is asked');
        return click(last);
      };
      await type(1, 'forty');
      await confirm();
      await settled();
      expect(sent).not.toHaveBeenCalled();
      expect(question()).toBeNull();
      await enter(1, '40');
      await approve();
      await settled();
      await confirm();
      await settled();
      expect(sent).toHaveBeenCalledOnce();
    });
  });
});

describe('a long list typed down with no pause between the keys and no signal', () => {
  const many = Array.from({ length: 30 }, (_, n) => ({
    ...rows[0],
    id: `019a0000-0000-7000-8000-${String(n).padStart(12, '0')}`,
    name: `Cable ${String(n)}`,
  }));

  afterEach(() => {
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  });

  it('marks every price that did not leave, and leaves none on its way', async () => {
    let wait = 0;
    const noSignal = vi.fn(
      () =>
        new Promise((_, reject) => {
          wait += 1;
          setTimeout(() => {
            reject(new TypeError('no signal'));
          }, wait % 7);
        }),
    );
    await unmount();
    await mount(
      <TypedPricesHolder priceListId={LIST} counts={sheet(many).counts} asked={{}}>
        <PriceSheet
          first={sheet(many)}
          input={{ priceListId: LIST, view: 'not_priced' }}
          typing
          listName="Retail"
        />
      </TypedPricesHolder>,
    );
    actions.setPrice = noSignal;
    actions.readPriceSheet = noSignal;
    // As a browser runs it: a state is drawn, and its effects run a moment after.
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', false);
    for (const box of table().querySelectorAll('input')) {
      box.focus();
      Reflect.set(HTMLInputElement.prototype, 'value', '10', box);
      box.dispatchEvent(new Event('input', { bubbles: true }));
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      // The answers of the boxes above come in between.
      await new Promise((next) => {
        setTimeout(next, 0);
      });
    }
    await vi.waitFor(() => {
      expect(table().querySelectorAll('input[aria-invalid="true"]')).toHaveLength(many.length);
    }, 5000);
    expect(table().textContent).not.toContain(words.saving);
  }, 20_000);
});
