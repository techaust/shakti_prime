import {
  newId,
  type LinkedVoucherDto,
  type PermissionGrant,
  type ReconQueueItemDto,
  type ReconVoucherDto,
} from '@shakti/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pageMarkup } from '../../../../screens/render-page';

// Tally work's records and the page that finds the order of one, drawn from stand-in answers: which
// button a record has, what the page says a match does, and what stands there with nothing to do or
// with a read that failed. The reads and commands are proved on the database (`reconciliation.test.ts`).

const caller = vi.hoisted((): { principal: unknown } => ({ principal: undefined }));
const tally = vi.hoisted(() => ({
  listReconQueue: vi.fn(),
  listLinkedVouchers: vi.fn(),
  readTallyWorkCounts: vi.fn(),
  readTallyLastRead: vi.fn(),
  readReconVoucher: vi.fn(),
  searchReconOrders: vi.fn(),
  linkVoucher: vi.fn(),
  unlinkVoucher: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
  usePathname: () => '/finance/reconciliation',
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
      access: { entities: [{ entityId: 1, entityName: 'Shakti Supreme' }] },
    }),
}));
const elsewhere = vi.hoisted(() => ({ findRecordElsewhere: vi.fn() }));
vi.mock('../../../../actions/record-place', () => elsewhere);
vi.mock('../../../../actions/reconciliation', () => tally);

const { default: RecordsPage } = await import('./page');
const { recordWords } = await import('../../../../components/finance/tally-record');
const { default: FindPage } = await import('./[voucherId]/page');

const MATCHES: PermissionGrant[] = [
  { key: 'finance.recon.write', scope: 'entity' },
  { key: 'crm.account.read', scope: 'entity' },
];
const SEES_COSTS: PermissionGrant[] = [...MATCHES, { key: 'finance.cost.read', scope: 'entity' }];

function as(permissions: PermissionGrant[]): void {
  caller.principal = { id: newId(), kind: 'user', entityIds: [1], permissions };
}

const ok = <T,>(data: T) => Promise.resolve({ ok: true, data });
const order = newId();
const candidate = (owed: string, soNo = 'SO-1179'): ReconQueueItemDto['candidates'][number] => ({
  orderId: order,
  soNo,
  refType: 'sales_order',
  refId: order,
  number: soNo,
  method: 'buyer_order_no',
  orderState: 'confirmed',
  owed,
  customerName: 'Asha Verma',
});
const record: ReconQueueItemDto = {
  voucherId: newId(),
  entityId: 1,
  tallyCompany: 'Books A',
  type: 'receipt',
  voucherNo: 'RCT-0412',
  voucherDate: '2026-12-22',
  partyName: 'Asha Verma Bassi',
  partyGstin: null,
  buyerOrderNo: null,
  amount: '36000.00',
  version: 7,
  state: 'unlinked',
  restricted: false,
  candidates: [candidate('36500.00')],
};
const queue = (...items: ReconQueueItemDto[]) => {
  tally.listReconQueue.mockReturnValue(ok({ items, nextCursor: null }));
};
const records = async (query: Record<string, string> = {}) =>
  pageMarkup(await RecordsPage({ searchParams: Promise.resolve(query) }));

beforeEach(() => {
  vi.clearAllMocks();
  as(MATCHES);
  queue(record);
  elsewhere.findRecordElsewhere.mockReturnValue(ok(null));
  tally.readTallyWorkCounts.mockReturnValue(
    ok({
      entityId: 1,
      toMatch: 5,
      heldChecks: 1,
      monthsToRecord: { months: 1, oldest: '2026-11' },
      matched: 1204,
    }),
  );
  tally.readTallyLastRead.mockReturnValue(
    ok({ entityId: 1, lastReadAt: '2026-01-05T05:40:00Z', book: null }),
  );
});

describe('the records to match', () => {
  it('names the record, the order it seems to belong to and what stays to be paid', async () => {
    const page = await records();
    expect(page).toContain('Asha Verma Bassi');
    expect(page).toMatch(/Receipt RCT-0412, <time[^>]*>22-12-2026<\/time>/);
    expect(page).toContain('₹36,000.00');
    expect(page).toContain('SO-1179');
    expect(page).toContain('It owes ₹36,500.00, so ₹500.00 stays to be paid.');
    expect(page).toContain('aria-label="Match Receipt RCT-0412 to order SO-1179"');
    expect(page).toContain('Find another order');
  });

  it('says when it settles all, and offers no Match for more than the order owes', async () => {
    queue({ ...record, amount: '36500.00' });
    expect(await records()).toContain('This settles all that is still owed on it.');
    queue({ ...record, amount: '40000.00' });
    const page = await records();
    expect(page).toContain('It owes only ₹36,500.00, less than this record.');
    expect(page).not.toContain('aria-label="Match ');
    expect(page).toContain('aria-label="Find the order for Receipt RCT-0412"');
  });

  it('says in the question what the row says is then paid', async () => {
    const words = await recordWords();
    const asked = (owed: string, over: Partial<ReconQueueItemDto> = {}) =>
      words.match({ ...record, ...over }, { soNo: 'SO-1179', customerName: 'Asha Verma', owed })
        .words.detail;
    expect(asked('36500.00')).toBe(
      'Receipt RCT-0412 of ₹36,000.00 from Asha Verma Bassi is then matched to order SO-1179 of Asha Verma. It owes ₹36,500.00, so ₹500.00 stays to be paid.',
    );
    expect(asked('36000.00')).toContain('This settles all that is still owed on it.');
    expect(asked('36500.00', { type: 'sales' })).toContain('invoiced');
  });

  it('says that nothing is owed any more, in place of a sum of nothing', async () => {
    queue({ ...record, candidates: [candidate('0.00')] });
    const one = await records();
    expect(one).toContain('Nothing is owed on it any more.');
    expect(one).not.toContain('₹0.00');
    expect(one).not.toContain('aria-label="Match ');
    queue({ ...record, candidates: [candidate('0.00'), candidate('9000.00', 'SO-1190')] });
    const several = await records();
    expect(several).toContain('Nothing is owed on it any more.');
    expect(several).not.toContain('₹0.00');
  });

  it('finds records by a name or a number, and says when none is found', async () => {
    const page = await records({ q: ' asha ', company: '1' });
    expect(tally.listReconQueue).toHaveBeenCalledWith(
      expect.objectContaining({ entityId: 1, q: 'asha' }),
    );
    expect(page).toContain('Name or number');
    queue();
    const none = await records({ q: 'zzz' });
    expect(none).toContain('No record found for “zzz”');
    expect(none).toContain('Clear the search');
    expect(none).not.toContain('Every record is matched');
    // One letter is no search yet.
    await records({ q: 'z' });
    expect(tally.listReconQueue.mock.lastCall?.[0]).not.toHaveProperty('q');
    tally.listLinkedVouchers.mockReturnValue(ok({ items: [], nextCursor: null }));
    expect(await records({ view: 'matched', q: 'zzz' })).toContain('It may be under To match.');
    expect(tally.listLinkedVouchers).toHaveBeenCalledWith(expect.objectContaining({ q: 'zzz' }));
  });

  it('counts what a search finds on both tabs of records, and keeps it from one to the other', async () => {
    const page = await records({ q: ' asha\u0000 ' });
    expect(tally.readTallyWorkCounts).toHaveBeenLastCalledWith({ entityId: 1, q: 'asha' });
    expect(tally.listReconQueue).toHaveBeenCalledWith(expect.objectContaining({ q: 'asha' }));
    expect(page).toContain('href="/finance/reconciliation?view=matched&q=asha"');
    tally.listLinkedVouchers.mockReturnValue(ok({ items: [], nextCursor: null }));
    const matched = await records({ view: 'matched', q: 'asha' });
    expect(matched).toContain('href="/finance/reconciliation?q=asha"');
    // Without a search the counts are of every record, and the way has none.
    const all = await records();
    expect(tally.readTallyWorkCounts).toHaveBeenLastCalledWith({ entityId: 1 });
    expect(all).toContain('href="/finance/reconciliation?view=matched"');
  });

  it('lets a person choose where several orders fit, and find one where none does', async () => {
    queue({ ...record, candidates: [candidate('36500.00'), candidate('9000.00', 'SO-1190')] });
    const several = await records();
    expect(several).toContain('Choose the order');
    expect(several).toContain('SO-1190');
    expect(several).not.toContain('aria-label="Match ');
    queue({ ...record, partyName: null, voucherNo: '', candidates: [] });
    const none = await records();
    expect(none).toContain('No order found');
    expect(none).toContain('No name given');
    expect(none).toContain('Receipt without a number');
    expect(none).toContain(`href="/finance/reconciliation/${record.voucherId}"`);
  });

  it('has nothing to press on a purchase or on a record gone from Tally', async () => {
    queue(
      { ...record, voucherId: newId(), type: 'purchase', restricted: true, candidates: [] },
      { ...record, voucherId: newId(), state: 'tombstoned', candidates: [] },
    );
    const page = await records();
    expect(page).toContain('A purchase is not matched to an order');
    expect(page).toContain('Removed in Tally');
    expect(page).not.toContain('>Match<');
    expect(page).not.toContain('Find the order');
  });

  it('says when Tally was last read and what waits on each tab', async () => {
    const page = await records();
    expect(page).toMatch(
      /Read from Tally on <time[^>]*><span class="whitespace-nowrap">05-01-2026<\/span> 11:10<\/time>/,
    );
    expect(page).toContain('Nothing here changes Tally.');
    expect(page).toContain('href="/tally-checks"');
    expect(page).toContain('1,204');
    // The stock's months are for a reader of costs alone.
    expect(page).not.toContain('Month-end stock');
    as(SEES_COSTS);
    expect(await records()).toContain('href="/finance/stock-valuation"');
  });

  it('names the book furthest behind where the company keeps several', async () => {
    const last = (lastReadAt: string | null) => {
      tally.readTallyLastRead.mockReturnValue(ok({ entityId: 1, lastReadAt, book: 'Books B' }));
    };
    last('2026-01-05T05:40:00Z');
    expect(await records()).toMatch(
      /The one furthest behind, Books B, was read on <time[^>]*><span class="whitespace-nowrap">05-01-2026<\/span> 11:10<\/time>\./,
    );
    last(null);
    expect(await records()).toContain('The book Books B has not been read yet.');
  });

  it('is calm with nothing to match, and keeps its tabs when a read failed', async () => {
    queue();
    expect(await records()).toContain('Every record is matched');
    // Nothing was ever read: that is not the same as everything matched.
    tally.readTallyLastRead.mockReturnValue(ok({ entityId: 1, lastReadAt: null, book: null }));
    const never = await records();
    expect(never).toContain('Nothing has come from Tally yet');
    expect(never).toContain('An Executive connects Tally in Settings.');
    expect(never).not.toContain('Every record is matched');
    tally.listReconQueue.mockResolvedValue({ ok: false, error: 'internal', reference: 'AB12' });
    tally.readTallyWorkCounts.mockResolvedValue({ ok: false, error: 'internal' });
    tally.readTallyLastRead.mockResolvedValue({ ok: false, error: 'internal' });
    const failed = await records();
    expect(failed).toContain('The records from Tally did not load');
    expect(failed).toContain('AB12');
    expect(failed).toContain('Daily check');
  });
});

describe('the records matched', () => {
  const linked: LinkedVoucherDto = {
    voucherId: newId(),
    entityId: 1,
    type: 'receipt',
    voucherNo: 'RCT-0361',
    voucherDate: '2026-12-03',
    partyName: 'Geeta Sharma',
    amount: '40000.00',
    linkId: newId(),
    orderId: order,
    soNo: 'SO-1120',
    refType: 'sales_order',
    method: 'gstin',
    applied: '40000.00',
    linkedAt: '2026-12-03T10:00:00.000000Z',
  };

  it('names the order and how it was matched, with Undo under More', async () => {
    tally.listLinkedVouchers.mockReturnValue(ok({ items: [linked], nextCursor: 'next' }));
    const page = await records({ view: 'matched' });
    expect(page).toContain('Geeta Sharma');
    expect(page).toContain(`href="/orders/1/${order}"`);
    expect(page).toContain("By the customer's GSTIN");
    expect(page).toContain('aria-label="More about Receipt RCT-0361"');
    expect(page).toContain('href="/finance/reconciliation?view=matched&show=2"');
    expect(tally.listReconQueue).not.toHaveBeenCalled();
  });

  it('says so when nothing is matched yet', async () => {
    tally.listLinkedVouchers.mockReturnValue(ok({ items: [], nextCursor: null }));
    expect(await records({ view: 'matched' })).toContain('No record is matched yet');
  });
});

describe('finding the order of one record', () => {
  const near = {
    orderId: newId(),
    soNo: 'SO-1163',
    orderState: 'confirmed' as const,
    customerName: 'Ravi Kumar',
    village: 'Phagi',
    owed: '61000.00',
    dueNow: '36000.00',
    payment: { label: 'First payment', owed: '36000.00' },
    difference: '0.00',
  };
  const data: ReconVoucherDto = { voucher: { ...record, candidates: [] }, near: [near] };
  const find = async (query: Record<string, string> = {}, voucherId = record.voucherId) =>
    pageMarkup(
      await FindPage({
        params: Promise.resolve({ voucherId }),
        searchParams: Promise.resolve(query),
      }),
    );
  beforeEach(() => {
    tally.readReconVoucher.mockReturnValue(ok(data));
  });

  it('shows the record and the orders that owe about its sum', async () => {
    const page = await find();
    expect(page).toContain(
      'Receipt RCT-0412 of <span class="whitespace-nowrap">22-12-2026</span>: ₹36,000.00, Asha Verma Bassi.',
    );
    expect(page).toContain('Orders that owe about this much');
    expect(page).toContain('First payment');
    expect(page).toContain('Exactly this sum is due');
    expect(page).toContain('aria-label="Match Receipt RCT-0412 to order SO-1163"');
    expect(tally.searchReconOrders).not.toHaveBeenCalled();
  });

  it('puts the orders it seems to belong to first, once', async () => {
    tally.readReconVoucher.mockReturnValue(
      ok({
        voucher: { ...record, candidates: [candidate('100.00'), candidate('200.00', 'SO-2')] },
        near: [{ ...near, orderId: order }],
      }),
    );
    const page = await find();
    expect(page).toContain('Orders it seems to belong to');
    expect(page).toContain('By the order number');
    expect(page).not.toContain('Orders that owe about this much');
  });

  it('has no button on an order that owes less than the record, and says why', async () => {
    const small = { ...near, owed: '500.00', dueNow: '500.00', payment: null };
    tally.readReconVoucher.mockReturnValue(ok({ ...data, near: [small] }));
    const page = await find();
    expect(page).toContain('It owes only ₹500.00, less than this record.');
    expect(page).not.toContain('aria-label="Match ');
  });

  it('searches the open orders, and says when more match or none does', async () => {
    tally.searchReconOrders.mockReturnValue(ok({ items: [near], more: true }));
    const page = await find({ q: 'ravi' });
    expect(tally.searchReconOrders).toHaveBeenCalledWith({ entityId: 1, q: 'ravi' });
    expect(page).toContain('Orders found');
    expect(page).toContain('More orders match.');
    tally.searchReconOrders.mockReturnValue(ok({ items: [], more: false }));
    expect(await find({ q: 'zzz' })).toContain('No open order matches “zzz”');
    tally.searchReconOrders.mockResolvedValue({ ok: false, error: 'internal' });
    expect(await find({ q: 'zzz' })).toContain('The orders did not load');
    // One letter is no search yet.
    tally.searchReconOrders.mockClear();
    await find({ q: 'z' });
    expect(tally.searchReconOrders).not.toHaveBeenCalled();
  });

  it('says that a record no longer waits, and has nothing to press for a purchase', async () => {
    tally.readReconVoucher.mockResolvedValue({
      ok: false,
      error: 'reconciliation_voucher_missing',
    });
    expect(await find()).toContain('This record no longer waits');
    // One of another of the person's companies is left to the screen that says whose it is.
    elsewhere.findRecordElsewhere.mockReturnValue(ok({ found: true, back: { entityId: 2 } }));
    await expect(find()).rejects.toThrow('not found');
    tally.readReconVoucher.mockReturnValue(
      ok({ voucher: { ...record, type: 'purchase', restricted: true, candidates: [] }, near: [] }),
    );
    const purchase = await find();
    expect(purchase).toContain('A purchase is not matched to an order');
    expect(purchase).not.toContain('type="search"');
    await expect(find({}, 'nothing')).rejects.toThrow('not found');
  });
});
