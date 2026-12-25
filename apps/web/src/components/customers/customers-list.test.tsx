// @vitest-environment jsdom
import type { CustomerRowDto } from '@shakti/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, settled, unmount } from '../../testing/mount';
import { CustomersList } from './customers-list';

// The customers list as its page shows it: the number's last digits in the row, and the foot.

vi.mock('../../actions/crm', () => ({ listCustomers: vi.fn() }));
vi.mock('../../actions/customers', () => ({ listCustomersWithWork: vi.fn() }));

afterEach(unmount);

const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const row = (n: number, phoneLast4: string | null): CustomerRowDto => ({
  id: id(n),
  accountId: id(100 + n),
  entityId: 1,
  name: 'Mohan Lal Saini',
  type: 'farm',
  phoneLast4,
  village: 'Renwal',
  ownerId: null,
  ownerName: null,
  open: null,
  openCount: 0,
  lastContact: null,
  callBlock: null,
  callLeadId: null,
});

describe('the customers list', () => {
  it('has each number’s last four digits beside the name, and says how many of the view stand there', async () => {
    await mount(
      <CustomersList
        initial={{ items: [row(1, '4417'), row(2, null)], nextCursor: 'next', truncated: false }}
        view="all"
        filters={{}}
        companies={undefined}
        total={Promise.resolve({ count: 84 })}
        empty={null}
      />,
    );
    await settled();
    expect(document.body.textContent).toMatch(/Mohan Lal Saini ?ends in 4417/);
    expect(document.body.textContent).not.toContain('ends in null');
    expect(document.querySelector('[role="status"]')?.textContent).toBe('2 of 84 shown');
  });
});
