import {
  newId,
  type CustomerDuesDto,
  type PaymentsDuePageDto,
  type PermissionGrant,
} from '@shakti/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pageMarkup } from '../../../../screens/render-page';

// Payments due and one customer's page, drawn from stand-in answers: what stands there with much,
// little and nothing owed and with a read that failed, and that no button is offered that has
// nothing to do. The reads are proved on the database (`payments-due.test.ts`).

const caller = vi.hoisted((): { principal: unknown } => ({ principal: undefined }));
const due = vi.hoisted(() => ({
  listPaymentsDue: vi.fn(),
  readCustomerDues: vi.fn(),
  readCustomerReach: vi.fn(),
  exportAgeing: vi.fn(),
}));
const tally = vi.hoisted(() => ({ readTallyWorkCounts: vi.fn() }));

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
  redirect: vi.fn(),
  usePathname: () => '/finance/ageing',
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock(
  'next-intl/server',
  async () => (await import('../../../../screens/render-page')).serverWords,
);
vi.mock('../../../../auth/current-principal', () => ({
  currentSession: () =>
    Promise.resolve({
      principal: caller.principal,
      access: {
        entities: [
          { entityId: 1, entityName: 'Shakti Supreme' },
          { entityId: 2, entityName: 'Shakti Motor Pumps' },
        ],
      },
    }),
}));
vi.mock('../../../../actions/collections', () => due);
vi.mock('../../../../actions/reconciliation', () => tally);

const { default: ListPage } = await import('./page');
const { default: CustomerPage } = await import('./[accountId]/page');

const READS: PermissionGrant[] = [{ key: 'finance.read', scope: 'entity' }];
const OWN: PermissionGrant[] = [{ key: 'finance.read', scope: 'own' }];
const MATCHES: PermissionGrant[] = [...READS, { key: 'finance.recon.write', scope: 'entity' }];
const EXPORTS: PermissionGrant[] = [...READS, { key: 'reports.export', scope: 'team' }];

function as(permissions: PermissionGrant[], entityIds = [1]): void {
  caller.principal = { id: newId(), kind: 'user', entityIds, permissions };
}

const ok = <T,>(data: T) => Promise.resolve({ ok: true, data });
const account = newId();
const sum = (customers: number, owed: string) => ({ customers, owed });
const NOTHING: PaymentsDuePageDto = {
  entityId: 1,
  kind: 'all',
  view: 'long_late',
  sort: 'oldest',
  asOf: '2026-12-23',
  bucketDays: [30, 60, 90],
  totals: { first: '0.00', second: '0.00', third: '0.00', beyond: '0.00', total: '0.00' },
  late: sum(0, '0.00'),
  views: { long_late: sum(0, '0.00'), newly_late: sum(0, '0.00'), all: sum(0, '0.00') },
  items: [],
  nextCursor: null,
};
const SOME: PaymentsDuePageDto = {
  ...NOTHING,
  totals: { ...NOTHING.totals, first: '5000.00', second: '70000.00', total: '75000.00' },
  late: sum(1, '70000.00'),
  views: { long_late: sum(1, '70000.00'), newly_late: sum(0, '0.00'), all: sum(2, '75000.00') },
  items: [
    {
      accountId: account,
      name: 'Asha Verma',
      type: 'farm',
      village: 'Bassi',
      dealer: false,
      owed: '70000.00',
      oldestDueOn: '2026-11-15',
      daysLate: 38,
      orders: 1,
      order: { id: newId(), soNo: 'SO-1131' },
      lastReminderOn: '2026-11-22',
    },
  ],
};
const list = async (query: Record<string, string> = {}) =>
  pageMarkup(await ListPage({ searchParams: Promise.resolve(query) }));

beforeEach(() => {
  vi.clearAllMocks();
  as(READS);
  due.listPaymentsDue.mockReturnValue(ok(SOME));
  due.readCustomerReach.mockReturnValue(ok([]));
  tally.readTallyWorkCounts.mockReturnValue(ok({ toMatch: 2 }));
});

describe('Payments due', () => {
  it('says what is late, who owes, how late, the last reminder and the sum', async () => {
    const page = await list();
    expect(page).toContain('₹70,000.00 is past its day, from 1 customer of Shakti Supreme.');
    expect(page).toContain('Asha Verma');
    expect(page).toContain('Bassi, Farm');
    expect(page).toContain('38 days');
    expect(page).toContain('SO-1131');
    expect(page).toMatch(/Last on <time[^>]*>22-11-2026<\/time>/);
    expect(page).toContain('Total, 1 customer');
    // Its way leads to what the customer owes.
    expect(page).toContain(`href="/finance/ageing/${account}"`);
  });

  it('offers Call only with a number the reader may see', async () => {
    expect(await list()).not.toContain('tel:');
    due.readCustomerReach.mockReturnValue(
      ok([
        {
          accountId: account,
          phone: { e164: '+919800000001', contactName: 'Asha' },
          noCall: null,
          threadId: null,
        },
      ]),
    );
    expect(await list()).toContain('href="tel:+919800000001"');
    // A row without the button says why.
    for (const [noCall, why] of [
      ['no_number', 'No phone number'],
      ['do_not_call', 'Not to be called'],
    ]) {
      due.readCustomerReach.mockReturnValue(
        ok([{ accountId: account, phone: null, noCall, threadId: null }]),
      );
      const without = await list();
      expect(without).toContain(why);
      expect(without).not.toContain('tel:');
    }
    // Numbers that cannot be read take nothing else away.
    due.readCustomerReach.mockResolvedValue({ ok: false, error: 'forbidden' });
    const page = await list();
    expect(page).toContain('Asha Verma');
    expect(page).not.toContain('tel:');
  });

  it('says to a reader of a part of the orders that it is a part', async () => {
    expect(await list()).not.toContain('orders you see');
    as(OWN);
    expect(await list()).toContain('This counts only the orders you see.');
  });

  it('names the records waiting in Tally only to whoever may match them', async () => {
    expect(await list()).not.toContain('records from Tally');
    expect(tally.readTallyWorkCounts).not.toHaveBeenCalled();
    as(MATCHES);
    expect(await list()).toContain('2 records from Tally wait to be matched');
    tally.readTallyWorkCounts.mockReturnValue(ok({ toMatch: 0 }));
    expect(await list()).not.toContain('from Tally');
  });

  it('offers the download to whoever may take it, when something is owed', async () => {
    expect(await list()).not.toContain('Download the full list');
    as(EXPORTS);
    expect(await list()).toContain('Download the full list');
    due.listPaymentsDue.mockReturnValue(ok(NOTHING));
    expect(await list()).not.toContain('Download the full list');
  });

  it('says why a tab is empty, and where the others are', async () => {
    due.listPaymentsDue.mockReturnValue(ok({ ...SOME, items: [], nextCursor: null }));
    const none = await list();
    expect(none).toContain('No payment is more than 30 days late');
    expect(none).toContain('href="/finance/ageing?view=all"');
    expect(await list({ q: 'zzz' })).toContain('Nobody who owes matches “zzz”');
    due.listPaymentsDue.mockReturnValue(ok(NOTHING));
    const nobody = await list();
    expect(nobody).toContain('Nobody owes anything today');
    expect(nobody).toContain('Nothing owed to Shakti Supreme is past its day.');
  });

  it('keeps its tabs and filters when the list did not load', async () => {
    due.listPaymentsDue.mockResolvedValue({ ok: false, error: 'internal', reference: 'AB12' });
    const page = await list();
    expect(page).toContain('The payments due did not load');
    expect(page).toContain('Try again');
    expect(page).toContain('AB12');
    expect(page).toContain('Past 30 days');
  });

  it('grows a step at a time, and keeps the tab and the filters', async () => {
    due.listPaymentsDue.mockReturnValue(ok({ ...SOME, nextCursor: 'next' }));
    expect(await list({ view: 'all', kind: 'dealer' })).toContain(
      'href="/finance/ageing?view=all&kind=dealer&show=2"',
    );
  });

  it('offers a company only where the top bar has not chosen one', async () => {
    expect(await list()).not.toContain('Shakti Motor Pumps');
    as(READS, [1, 2]);
    expect(await list()).toContain('Shakti Motor Pumps');
    due.listPaymentsDue.mockClear();
    await list({ company: '2' });
    expect(due.listPaymentsDue).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ entityId: 2 }),
    );
    await expect(list({ company: '3' })).rejects.toThrow('not found');
  });

  it('puts the company before the search box, which a phone shows first', async () => {
    as(READS, [1, 2]);
    const page = await list();
    expect(page.indexOf('aria-label="Company"')).toBeGreaterThan(0);
    expect(page.indexOf('aria-label="Company"')).toBeLessThan(page.indexOf('type="search"'));
  });

  it('says what waits in the other companies the reader works in, and leads there', async () => {
    const owedIn: Record<number, unknown> = { 1: ok(NOTHING), 2: ok(SOME) };
    due.listPaymentsDue.mockImplementation(
      ({ entityId }: { entityId: number }) => owedIn[entityId],
    );
    expect(await list()).not.toContain('Also waiting in');
    expect(due.listPaymentsDue).toHaveBeenCalledTimes(1);
    as(READS, [1, 2]);
    const page = await list();
    expect(page).toContain('Nobody owes anything today');
    expect(page).toMatch(
      /<a [^>]*href="\/finance\/ageing\?company=2&view=all"[^>]*>Shakti Motor Pumps 2<\/a>/,
    );
    // From there nothing waits in the first, and a count that cannot be read is left out.
    expect(await list({ company: '2' })).not.toContain('Also waiting in');
    owedIn[2] = Promise.resolve({ ok: false, error: 'internal' });
    expect(await list()).not.toContain('Also waiting in');
  });
});

const DUES: CustomerDuesDto = {
  entityId: 1,
  accountId: account,
  name: 'Asha Verma',
  type: 'farm',
  village: 'Bassi',
  asOf: '2026-12-23',
  owed: '70000.00',
  oldestDueOn: '2026-11-15',
  daysLate: 38,
  orders: [
    {
      id: newId(),
      soNo: 'SO-1131',
      soldByName: 'Ravi Kumar',
      owed: '70000.00',
      payments: [
        {
          id: newId(),
          label: 'Last payment',
          amount: '90000.00',
          owed: '70000.00',
          dueOn: '2026-11-15',
          daysLate: 38,
        },
      ],
    },
  ],
  reminders: [
    {
      id: newId(),
      orderId: newId(),
      soNo: 'SO-1131',
      label: 'Last payment',
      remindedOn: '2026-11-22',
      daysAfterDue: 7,
      amountDue: '70000.00',
      withUpi: true,
    },
  ],
  reminderDays: [0, 3, 7],
  remindersOver: true,
};
const customer = async (query: Record<string, string> = {}, accountId = account) =>
  pageMarkup(
    await CustomerPage({
      params: Promise.resolve({ accountId }),
      searchParams: Promise.resolve(query),
    }),
  );

describe('what one customer owes', () => {
  beforeEach(() => {
    due.readCustomerDues.mockReturnValue(ok(DUES));
  });

  it('says the sum, the payments, the reminders and that a person must call now', async () => {
    const page = await customer();
    expect(page).toContain('38 days late');
    expect(page).toContain('Owes ₹70,000.00 to Shakti Supreme. Farm, Bassi.');
    expect(page).toContain('The reminders have stopped');
    expect(page).toContain('7 days after the payment fell due.');
    expect(page).toContain('A call is the next step.');
    expect(page).toContain('Part paid, of ₹90,000.00');
    expect(page).toContain('Ravi Kumar');
  });

  it('says that no reminder went when none did, and not that they stopped', async () => {
    due.readCustomerDues.mockReturnValue(ok({ ...DUES, reminders: [], remindersOver: true }));
    const page = await customer();
    expect(page).toContain('No reminder went');
    expect(page).toContain('None goes later than 7 days after a payment falls due.');
    expect(page).toContain('A call is the next step.');
    expect(page).not.toContain('The reminders have stopped');
    expect(page).not.toContain('None has gone for these payments. A call');
  });

  it('does not ask for a call that cannot be made', async () => {
    due.readCustomerReach.mockReturnValue(
      ok([{ accountId: account, phone: null, noCall: 'do_not_call', threadId: null }]),
    );
    const page = await customer();
    expect(page).toContain('This customer is not to be called.');
    expect(page).not.toContain('A call is the next step.');
  });

  it('says to a reader of a part of the orders that the sum is of those', async () => {
    as(OWN);
    const page = await customer();
    expect(page).toContain('Owes ₹70,000.00 to Shakti Supreme on the orders you see.');
    expect(page).toContain('On orders you see');
    expect(page).not.toContain('Owes in all');
    due.readCustomerDues.mockReturnValue(
      ok({ ...DUES, owed: '0.00', oldestDueOn: null, daysLate: 0, orders: [], reminders: [] }),
    );
    expect(await customer()).toContain(
      'Owes nothing to Shakti Supreme today on the orders you see.',
    );
  });

  it('says that a reminder may still go, and until when', async () => {
    due.readCustomerDues.mockReturnValue(ok({ ...DUES, reminders: [], remindersOver: false }));
    const page = await customer();
    expect(page).toContain('A reminder may still go on WhatsApp');
    expect(page).toContain('None goes later than 7 days after a payment falls due.');
  });

  it('leads back to the list as it was', async () => {
    expect(await customer({ view: 'all', q: 'bassi', show: '2' })).toContain(
      'href="/finance/ageing?view=all&q=bassi&show=2"',
    );
  });

  it('has Call and Message only with a number and a chat', async () => {
    const without = await customer();
    expect(without).not.toContain('tel:');
    expect(without).not.toContain('/messages');
    const threadId = newId();
    due.readCustomerReach.mockReturnValue(
      ok([
        {
          accountId: account,
          phone: { e164: '+919800000001', contactName: 'Asha' },
          noCall: null,
          threadId,
        },
      ]),
    );
    const page = await customer();
    expect(page).toContain('href="tel:+919800000001"');
    expect(page).toContain(`thread=${threadId}`);
  });

  it('is calm about a customer who has paid everything', async () => {
    due.readCustomerDues.mockReturnValue(
      ok({
        ...DUES,
        owed: '0.00',
        oldestDueOn: null,
        daysLate: 0,
        orders: [],
        reminders: [],
        remindersOver: false,
      }),
    );
    const page = await customer();
    expect(page).toContain('Nothing owed');
    expect(page).toContain('Every payment is in');
    expect(page).not.toContain('reminder may');
  });

  it('is not there for a customer whose payments the person does not read, or no customer', async () => {
    due.readCustomerDues.mockResolvedValue({ ok: false, error: 'account_missing' });
    await expect(customer()).rejects.toThrow('not found');
    await expect(customer({}, 'nobody')).rejects.toThrow('not found');
    due.readCustomerDues.mockResolvedValue({ ok: false, error: 'internal' });
    expect(await customer()).toContain('What this customer owes did not load');
  });
});
