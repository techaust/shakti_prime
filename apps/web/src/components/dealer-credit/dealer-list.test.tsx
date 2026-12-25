// @vitest-environment jsdom
import type { DealerStandingPageDto, DealerStandingRowDto } from '@shakti/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { mount, unmount } from '../../testing/mount';
import { DealerList } from './dealer-list';

vi.mock('../../actions/dealer-credit', () => ({}));
vi.mock('../../actions/orders', () => ({}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
afterEach(unmount);

const words = en.dealerCredit;
const dealer = (over: Partial<DealerStandingRowDto>): DealerStandingRowDto => ({
  entityId: 1,
  accountId: '01990000-0000-7000-8000-000000000001',
  name: 'Shree Traders',
  town: 'Dausa',
  reasons: [],
  creditLimit: '100000.00',
  creditDays: 30,
  outstanding: '40000.00',
  asOf: '2026-12-19',
  confirmedUnpaid: '0.00',
  exposure: '40000.00',
  left: '60000.00',
  overBy: null,
  oldestUnpaidInvoiceNo: null,
  oldestUnpaidInvoiceDate: null,
  oldestUnpaidAgeDays: null,
  lateDays: null,
  heldOrders: 0,
  readyOrders: 0,
  fromTally: false,
  ...over,
});

const show = (items: DealerStandingRowDto[], q?: string) =>
  mount(
    <DealerList
      first={{ items, nextCursor: null } as unknown as DealerStandingPageDto}
      input={{ view: 'attention', ...(q === undefined ? {} : { q }) }}
      companies={{ 1: 'Shakti Supreme', 2: 'Shakti Motor Pumps' }}
    />,
  );
const rows = () =>
  [...document.querySelectorAll('tbody tr')].map((tr) =>
    [...tr.querySelectorAll('td, th')].map((cell) => cell.textContent),
  );

it('says how a dealer stands with its reason, and what is left or over', async () => {
  await show([
    dealer({
      reasons: ['over_limit', 'overdue', 'order_held'],
      overBy: '25000.00',
      left: null,
      heldOrders: 2,
    }),
    dealer({
      entityId: 2,
      reasons: ['overdue'],
      oldestUnpaidInvoiceNo: 'INV-0912',
      lateDays: 23,
      fromTally: true,
    }),
    dealer({ accountId: '01990000-0000-7000-8000-000000000002', name: 'Maa Karni Agro' }),
  ]);
  const [over, late, fine] = rows();
  expect(over?.[0]).toBe('Shree TradersDausa, Shakti Supreme');
  expect(over?.[1]).toBe('Over the limitOver by ₹25,000.00. 2 orders are held');
  expect(over?.[4]).toBe('₹25,000.00 over');
  // The same dealer in another company is a row of its own.
  expect(late?.[0]).toBe('Shree TradersDausa, Shakti Motor Pumps');
  expect(late?.[1]).toBe('Invoice lateInvoice INV-0912, 23 days late');
  expect(late?.[2]).toContain('Tally, 19-12-2026');
  expect(fine?.[1]).toBe(words.badge.fine);
});

it('offers the dues of a dealer only where they are entered by hand', async () => {
  await show([dealer({}), dealer({ entityId: 2, fromTally: true })]);
  expect(rows().map((cells) => cells.at(-1))).toEqual([words.enterDues, '']);
  expect(document.querySelector('tbody button')?.getAttribute('aria-label')).toBe(
    'Enter dues of Shree Traders',
  );
});

it('does not say that nothing is owed where nobody entered it', async () => {
  const none = { creditLimit: null, left: null };
  await show([
    dealer({ ...none, outstanding: null, asOf: null }),
    dealer({ ...none, entityId: 2, outstanding: '0.00' }),
  ]);
  expect(rows().map((cells) => cells[1])).toEqual([
    words.badge.none,
    `${words.badge.none}${words.why.none}`,
  ]);
  expect(rows()[0]?.[2]).toBe(words.from.none);
});

it.each([
  [undefined, words.empty.attention],
  ['shree', words.noMatch],
])('says why no dealer is shown when %s is looked for', async (q, sentence) => {
  await show([], q);
  expect(document.body.textContent).toContain(sentence);
});
