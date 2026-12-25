// @vitest-environment jsdom
import type { TaxRateListRowDto } from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { button, click, field, mount, settled, type, unmount } from '../../testing/mount';
import { TaxSettingsScreen } from './tax-settings-screen';

// Prices and tax: a person types and reads the last day a rate applies, what applies today stands
// first, and a rate nobody has used can be taken back (docs/runs/phase7/vs-settings.md, H1, M5, D2,
// N1, N5 to N7).

const actions = vi.hoisted(() => ({
  setTaxRate: vi.fn(),
  setCompositeRule: vi.fn(),
  takeBackTaxRate: vi.fn(),
  takeBackCompositeRule: vi.fn(),
}));
vi.mock('../../actions/tax', () => actions);
vi.mock('../../actions/catalogue', () => ({}));
const refresh = vi.fn();
const router = { refresh, push: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const TODAY = '2026-12-24';
const rate = (n: number, row: Partial<TaxRateListRowDto>): TaxRateListRowDto => ({
  id: id(n),
  hsn: '8413',
  itemId: null,
  itemName: null,
  itemSku: null,
  ratePct: '12.00',
  effectiveFrom: '2026-04-01',
  lastDay: null,
  sourceRef: null,
  takeBack: null,
  ...row,
});
const rates = [
  rate(3, {
    ratePct: '18.00',
    effectiveFrom: '2027-04-01',
    takeBack: { goesOnId: id(2), goesOnLastDay: null },
  }),
  rate(2, { ratePct: '12.00', lastDay: '2027-03-31' }),
  rate(1, { ratePct: '5.00', effectiveFrom: '2025-04-01', lastDay: '2026-03-31' }),
];

const show = (rows = rates, view: 'rates' | 'split' = 'rates') =>
  mount(
    <TaxSettingsScreen
      settings={{ rates: rows, compositeRules: [], coversAllCompanies: true }}
      splitWork={['residential_rooftop', 'commercial_epc']}
      view={view}
      today={TODAY}
      canChooseAll={false}
    />,
  );
const text = () => document.body.textContent;
/** Opens what is fetched when it is first pressed, and waits for it. */
const open = async (what: HTMLElement) => {
  await click(what);
  await vi.waitFor(async () => {
    await settled();
    if (document.querySelector('[role="dialog"], [role="alertdialog"]') === null) {
      throw new Error('not open yet');
    }
  });
};

beforeEach(() => {
  for (const action of Object.values(actions)) action.mockReset();
});
afterEach(async () => {
  await settled();
  await unmount();
  vi.restoreAllMocks();
});

/** jsdom draws nothing, and focus goes only to what is drawn: here everything on the page is. */
const everythingDrawn = () =>
  vi
    .spyOn(Element.prototype, 'getClientRects')
    .mockReturnValue([{ width: 1, height: 1 }] as unknown as DOMRectList);
const focused = () => document.activeElement?.textContent;

describe('the GST rates', () => {
  it('stand with what applies today first, then what is to come, then what has ended', async () => {
    await show();
    const page = text();
    const places = ['Applying now', 'Still to come', '01-04-2027', 'Earlier'].map((w) =>
      page.indexOf(w),
    );
    expect(places).not.toContain(-1);
    // In the first table 12 %, until its last day; the one to come only under its own heading.
    expect(page.indexOf('12 %')).toBeLessThan(page.indexOf('Still to come'));
    expect(page.indexOf('18 %')).toBeGreaterThan(page.indexOf('Still to come'));
    expect(page).toContain('31-03-2027');
    expect(page).toContain('Last day');
    expect(page).not.toContain('Applies until');
  });

  it('offer Take back on one nobody has used alone, and say what goes on in its place', async () => {
    await show();
    // Once in the table and once in the cards of a phone.
    expect(
      [...document.querySelectorAll('button')].filter((b) => b.textContent === 'Take back'),
    ).toHaveLength(2);
    actions.takeBackTaxRate.mockResolvedValue({ ok: true, data: { id: id(3), goesOnId: id(2) } });
    await open(button('Take back'));
    expect(text()).toContain('Take back GST 18 % for HSN 8413?');
    expect(text()).toContain('From 01-04-2027, the 12 % before it goes on until it is changed.');
    // A reason is asked for first.
    await click(button('Take it back'));
    expect(actions.takeBackTaxRate).not.toHaveBeenCalled();
    const reason = document.querySelector('textarea');
    if (reason === null) throw new Error('no reason box');
    await type(reason, 'Typed for the wrong code');
    await click(button('Take it back'));
    await settled();
    expect(actions.takeBackTaxRate.mock.calls[0]?.[0]).toEqual({
      taxRateId: id(3),
      reason: 'Typed for the wrong code',
    });
    expect(refresh).toHaveBeenCalled();
  });

  it('give the focus to Add a rate once one is taken back, and to its own button when it is kept', async () => {
    everythingDrawn();
    await show();
    await open(button('Take back'));
    await click(button('Keep the rate'));
    await vi.waitFor(() => {
      expect(focused()).toBe('Take back');
    });
    actions.takeBackTaxRate.mockResolvedValue({ ok: true, data: { id: id(3), goesOnId: id(2) } });
    await open(button('Take back'));
    const reason = document.querySelector('textarea');
    if (reason === null) throw new Error('no reason box');
    await type(reason, 'Typed for the wrong code');
    await click(button('Take it back'));
    // The row goes with its button once the page is read again.
    await vi.waitFor(() => {
      expect(focused()).toBe('Add a rate');
    });
  });

  it('keep a date in one piece in the question', async () => {
    await show();
    await open(button('Take back'));
    const day = [...document.querySelectorAll('[role="alertdialog"] span')].find(
      (el) => el.textContent === '01-04-2027',
    );
    expect(day?.className).toContain('whitespace-nowrap');
  });

  it('say that nothing applies from the day of the only rate of a code', async () => {
    await show([rate(4, { takeBack: { goesOnId: null, goesOnLastDay: null } })]);
    await open(button('Take back'));
    expect(text()).toContain('Nothing else applies from 01-04-2026');
  });
});

describe('adding a rate', () => {
  const fill = async (from: string, last: string) => {
    await show();
    await open(button('Add a rate'));
    await type(field('rate-hsn'), '8541');
    await type(field('rate-pct'), '5');
    await type(field('rate-from'), from);
    if (last !== '') await type(field('rate-to'), last);
  };

  it('sends the last day as it was typed', async () => {
    actions.setTaxRate.mockResolvedValue({ ok: true, data: {} });
    await fill('01-01-2027', '31-03-2027');
    await click(button('Save rate'));
    await settled();
    expect(actions.setTaxRate.mock.calls[0]?.[0]).toEqual({
      hsn: '8541',
      ratePct: '5.00',
      effectiveFrom: '2027-01-01',
      lastDay: '2027-03-31',
    });
  });

  it('says at the last day that it stands before the first', async () => {
    await fill('01-01-2027', '31-12-2026');
    await click(button('Save rate'));
    expect(field('rate-to').getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById('rate-to-error')?.textContent).toContain(
      "can't be before the first day",
    );
    expect(actions.setTaxRate).not.toHaveBeenCalled();
  });

  it('asks about a first day more than a year away before anything is saved (M5)', async () => {
    actions.setTaxRate.mockResolvedValue({ ok: true, data: {} });
    await fill('01-04-2926', '');
    await open(button('Save rate'));
    await vi.waitFor(() => {
      expect(text()).toContain('Start on 01-04-2926?');
    });
    expect(actions.setTaxRate).not.toHaveBeenCalled();
    await click(button('Save with this date'));
    await settled();
    expect(actions.setTaxRate).toHaveBeenCalledTimes(1);
  });

  it('leads back to the date, not to Save, when the date is to be changed', async () => {
    everythingDrawn();
    await fill('01-04-2926', '');
    await open(button('Save rate'));
    await vi.waitFor(() => {
      expect(text()).toContain('Start on 01-04-2926?');
    });
    await click(button('Change the date'));
    await vi.waitFor(() => {
      expect(document.activeElement?.id).toBe('rate-from');
    });
    expect(actions.setTaxRate).not.toHaveBeenCalled();
  });

  it('asks about a first day that has passed too, and never about today', async () => {
    actions.setTaxRate.mockResolvedValue({ ok: true, data: {} });
    await fill('23-12-2026', '');
    await open(button('Save rate'));
    await vi.waitFor(() => {
      expect(text()).toContain('Start on 23-12-2026?');
    });
    expect(text()).toContain('That day is in the past. Quotes already made do not change.');
    expect(actions.setTaxRate).not.toHaveBeenCalled();
    await click(button('Change the date'));
    await settled();
    await type(field('rate-from'), '24-12-2026');
    await click(button('Save rate'));
    await settled();
    expect(actions.setTaxRate).toHaveBeenCalledTimes(1);
  });

  it('asks before a date typed alone is thrown away (L1)', async () => {
    await show();
    await open(button('Add a rate'));
    await type(field('rate-from'), '01-01-2027');
    await click(button('Cancel'));
    await vi.waitFor(() => {
      expect(text()).toContain('Leave without saving?');
    });
    // The form is still there, under the question.
    expect(field('rate-from').value).toBe('01-01-2027');
  });
});

describe('the splits', () => {
  it('are offered for the work that is taxed as one job, and for nothing taxed item by item', async () => {
    await show([], 'split');
    await open(button('Add a split'));
    const offered = [...document.querySelectorAll('#rule-segment option')].map(
      (o) => o.textContent,
    );
    expect(offered).toEqual(['Home rooftop solar', 'Commercial solar projects']);
    expect(text()).toContain('Farmer pumps and dealers’ goods are taxed item by item');
  });
});
