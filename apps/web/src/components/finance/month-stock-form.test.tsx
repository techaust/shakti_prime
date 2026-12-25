// @vitest-environment jsdom
import type { MonthStockValueDto } from '@shakti/contracts';
import type { Route } from 'next';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ActionResult } from '../../actions/result';
import { acted, button, click, heldAction, mount, settled, unmount } from '../../testing/mount';
import { MonthStockForm } from './month-stock-form';

// The month-end stock as it is typed: the difference is said at once, a figure that is none is
// asked for again, and another month is not opened over a figure typed and not recorded.

const actions = vi.hoisted(() => ({
  recordStockValuation: vi.fn(),
  reviseStockValuation: vi.fn(),
}));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('../../actions/stock-valuation', () => actions);
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/finance/stock-valuation/new',
  useSearchParams: () => new URLSearchParams(),
}));

// jsdom has no watcher of sizes, which the form's bar of buttons measures itself with.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  },
);

const words = en.stockValuation.form;
const href = (month: string) => `/finance/stock-valuation/new?month=${month}` as Route;
const VALUE = '4862400.00';
const form = (
  recorded?: { version: number; tallyValue: string; note: string },
  value: ComponentProps<typeof MonthStockForm>['value'] = VALUE,
) => (
  <MonthStockForm
    entityId={1}
    company="Shakti Supreme"
    month={{ key: '2026-11', name: 'November 2026', end: '2026-11-30' }}
    months={[
      { key: '2026-11', name: 'November 2026', href: href('2026-11') },
      { key: '2026-10', name: 'October 2026', href: href('2026-10') },
    ]}
    value={value}
    recorded={recorded}
    back={{ href: '/finance/stock-valuation', label: 'Month-end stock' }}
  />
);

/** Puts a value in a field as typing does, which React hears only through the element's own setter. */
async function type(id: string, value: string): Promise<void> {
  const field = document.getElementById(id);
  if (field === null) throw new Error(`no field ${id}`);
  await acted(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')?.set?.call(field, value);
    field.dispatchEvent(
      new Event(field instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }),
    );
  });
}
const page = () => document.body.textContent;

let held: ReturnType<typeof heldAction<ActionResult<unknown>>>;
beforeEach(() => {
  vi.clearAllMocks();
  held = heldAction();
  actions.recordStockValuation.mockImplementation(held.action);
  actions.reviseStockValuation.mockImplementation(held.action);
});
afterEach(unmount);

describe('recording a month', () => {
  it('says the difference as the figure is typed, and records it once', async () => {
    await mount(form());
    await type('tally-value', '48,50,900');
    expect(page()).toContain('₹11,500.00');
    await click(button(words.record));
    await click(button(words.record));
    expect(held.action).toHaveBeenCalledTimes(1);
    expect(held.action.mock.calls[0]?.[0]).toEqual({
      entityId: 1,
      month: '2026-11',
      tallyValue: '4850900.00',
      shownValue: VALUE,
    });
    await held.answer(0, { ok: true, data: {} });
    expect(router.push).toHaveBeenCalledWith('/finance/stock-valuation');
  });

  const answer: ActionResult<MonthStockValueDto> = {
    ok: true,
    data: {
      entityId: 1,
      month: '2026-11',
      monthEnd: '2026-11-30',
      bosValue: VALUE,
      recorded: false,
    },
  };

  it('is typed in while our value is being added up, and records once it is there', async () => {
    let arrive: (value: typeof answer) => void = () => undefined;
    await mount(form(undefined, new Promise((resolve) => (arrive = resolve))));
    await type('tally-value', '48,50,900');
    expect(page()).toContain(words.adding.value);
    expect(page()).toContain(words.adding.note);
    expect(button(words.record).disabled).toBe(true);
    await acted(() => {
      arrive(answer);
    });
    await settled();
    expect(page()).not.toContain(words.adding.value);
    expect(page()).toContain('₹11,500.00');
    await click(button(words.record));
    expect(held.action.mock.calls[0]?.[0]).toMatchObject({ shownValue: VALUE });
    await held.answer(0, { ok: true, data: {} });
  });

  it('says when our value could not be added up, and asks for it again', async () => {
    await mount(form(undefined, Promise.resolve({ ok: false, error: 'internal' })));
    await settled();
    expect(page()).toContain(words.failed.value);
    expect(button(words.record).disabled).toBe(true);
    await click(button(words.failed.again));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('reads our value again when it is no longer the one shown', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    await mount(form());
    await type('tally-value', '48,50,900');
    await click(button(words.record));
    await held.answer(0, { ok: false, error: 'stock_value_changed' });
    expect(page()).toContain(en.errors.stock_value_changed);
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(document.getElementById('tally-value')).toHaveProperty('value', '48,50,900');
  });

  it('asks for a figure that is missing, and records nothing', async () => {
    await mount(form());
    await click(button(words.record));
    expect(page()).toContain(words.valueInvalid);
    expect(document.activeElement?.id).toBe('tally-value');
    expect(held.action).not.toHaveBeenCalled();
  });

  it('says a lost answer in sight, and keeps what was typed', async () => {
    const seen = vi.fn();
    Element.prototype.scrollIntoView = seen;
    await mount(form());
    await type('tally-value', '48,50,900');
    await click(button(words.record));
    expect(seen).not.toHaveBeenCalled();
    await held.answer(0, { ok: false, error: 'connection_lost' });
    expect(page()).toContain(en.errors.connection_lost);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(document.getElementById('tally-value')).toHaveProperty('value', '48,50,900');
    expect(router.push).not.toHaveBeenCalled();
  });

  it('asks before another month is opened over what was typed', async () => {
    await mount(form());
    await type('month', '2026-10');
    expect(router.replace).toHaveBeenCalledWith(href('2026-10'));
    router.replace.mockClear();
    await type('tally-value', '10');
    await type('month', '2026-10');
    await settled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alertdialog"], [role="dialog"]')).not.toBeNull();
  });
});

describe('correcting a month', () => {
  it('asks why, and sends the version it corrects', async () => {
    await mount(form({ version: 2, tallyValue: '4712350.00', note: '' }));
    await click(button(words.save));
    expect(page()).toContain(words.reasonMissing);
    expect(held.action).not.toHaveBeenCalled();
    await type('reason', 'Figure retyped');
    await click(button(words.save));
    expect(actions.reviseStockValuation.mock.calls[0]?.[0]).toMatchObject({
      version: 2,
      reason: 'Figure retyped',
    });
    await held.answer(0, { ok: true, data: {} });
  });
});

describe('a month a colleague changed meanwhile', () => {
  const theirs = {
    what: 'month_stock' as const,
    bosValue: '4862400.00',
    tallyValue: '4850000.00',
    note: 'Two pumps not billed',
    by: 'Lata Soni',
  };
  const typedIn = (id: string) =>
    (document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement).value;
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('is said with the new figure, keeps what was typed, and is corrected from there', async () => {
    await mount(form({ version: 2, tallyValue: '4712350.00', note: '' }));
    await type('tally-value', '48,50,900');
    await type('reason', 'Figure retyped');
    await click(button(words.save));
    await held.answer(0, {
      ok: false,
      error: 'stock_check_corrected',
      moneyChanged: { ...theirs, version: 3 },
    });
    expect(page()).toContain(
      'This month was corrected by Lata Soni while this page was open: it is now ₹48,50,000.00 in Tally. Nothing was saved now. The note with it: “Two pumps not billed”',
    );
    expect(router.refresh).not.toHaveBeenCalled();
    expect([typedIn('tally-value'), typedIn('reason')]).toEqual(['48,50,900', 'Figure retyped']);
    // The note, which nobody typed in, says theirs, so that saving does not take it away unseen.
    expect(typedIn('note')).toBe(theirs.note);
    await click(button(words.save));
    expect(actions.reviseStockValuation.mock.calls[1]?.[0]).toMatchObject({
      version: 3,
      tallyValue: '4850900.00',
      note: theirs.note,
      reason: 'Figure retyped',
    });
    await held.answer(1, { ok: true, data: {} });
  });

  it('turns recording into a correction once a colleague recorded it, and asks why', async () => {
    await mount(form());
    await type('tally-value', '48,50,900');
    await click(button(words.record));
    await held.answer(0, {
      ok: false,
      error: 'stock_check_exists',
      moneyChanged: { ...theirs, version: 1, note: null, by: null },
    });
    expect(page()).toContain(
      'This month was recorded by a colleague while this page was open: ₹48,50,000.00 in Tally. Nothing was saved now. What you typed is still here.',
    );
    expect(page()).toContain('Correct November 2026');
    expect(typedIn('tally-value')).toBe('48,50,900');
    await click(button(words.save));
    expect(page()).toContain(words.reasonMissing);
    expect(actions.reviseStockValuation).not.toHaveBeenCalled();
    await type('reason', 'Counted again');
    await click(button(words.save));
    expect(actions.reviseStockValuation.mock.calls[0]?.[0]).toMatchObject({
      version: 1,
      tallyValue: '4850900.00',
      reason: 'Counted again',
    });
    await held.answer(1, { ok: true, data: {} });
  });
});
