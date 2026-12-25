// @vitest-environment jsdom
import type { LeadRowDto, LeadRowsPageDto } from '@shakti/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { again, click, mount, button, settled, unmount } from '../../testing/mount';
import type { ViewTotal } from '../screens/shown-of';
import { LeadsList } from './leads-list';

// The leads list as its page shows it: whose row it is by the number's last digits, and how much of
// the view stands there while more follows.

const server = vi.hoisted(() => ({ listLeadRows: vi.fn() }));
vi.mock('../../actions/leads-list', () => ({ listLeadRows: server.listLeadRows }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

afterEach(unmount);

const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const row = (n: number, change: Partial<LeadRowDto> = {}): LeadRowDto => ({
  id: id(n),
  entityId: 1,
  accountId: id(100 + n),
  state: 'open',
  customerName: 'Ramesh Choudhary',
  village: 'Phulera',
  segment: 'farmer_pumps',
  size: null,
  stageName: 'New enquiry',
  since: '2026-12-23T04:30:00.000Z',
  owner: { id: id(200), name: 'Kavita Sharma' },
  waitsFor: null,
  phoneLast4: '4417',
  callBlock: null,
  mayCall: true,
  mayGiveOut: false,
  ...change,
});
const page = (items: LeadRowDto[], nextCursor: string | null): LeadRowsPageDto => ({
  items,
  nextCursor,
  searchCapped: false,
});
const first = page([row(1), row(2, { phoneLast4: '9050' }), row(3, { phoneLast4: null })], 'next');
const list = (total: Promise<ViewTotal>, initial = first) => (
  <LeadsList
    initial={initial}
    view="open"
    filters={{}}
    own={false}
    companies={undefined}
    total={total}
    empty={null}
  />
);
const foot = () => document.querySelector('[role="status"]')?.textContent;
const text = () => document.body.textContent;

describe('a row', () => {
  it('has the number’s last four digits beside the name, so two of one name are told apart', async () => {
    await mount(list(Promise.resolve(undefined)));
    // The table and a phone's rows are both in the page, one of them shown.
    expect(text().match(/Ramesh Choudhary ?ends in 4417/g)?.length).toBeGreaterThan(0);
    expect(text().match(/Ramesh Choudhary ?ends in 9050/g)?.length).toBeGreaterThan(0);
    expect(text()).not.toContain('ends in null');
  });
});

describe('the foot', () => {
  it('says how many are shown of how many, once the view is counted', async () => {
    let count: (total: ViewTotal) => void = () => undefined;
    const total = new Promise<ViewTotal>((resolve) => {
      count = resolve;
    });
    await mount(list(total));
    expect(foot()).toBe('3 shown');
    count({ count: 1240 });
    await settled();
    expect(foot()).toBe('3 of 1,240 shown');
    server.listLeadRows.mockResolvedValue({ ok: true, data: page([row(4)], null) });
    await click(button('Show more'));
    await settled();
    expect(foot()).toBe('All 4 are shown');
  });

  it('says that there are more than were counted, and never fewer than stand there', async () => {
    await mount(list(Promise.resolve({ count: 1000, more: true })));
    await settled();
    expect(foot()).toBe('3 of 1,000+ shown');
    // Counted before the last leads came in.
    await again(list(Promise.resolve({ count: 2 })));
    await settled();
    expect(foot()).toBe('3 shown');
  });
});
