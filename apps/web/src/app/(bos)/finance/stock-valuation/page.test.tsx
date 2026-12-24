import { newId, type PermissionGrant, type StockValuationCheckDto } from '@shakti/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pageMarkup } from '../../../../screens/render-page';

// The month-end stock, one month and the form, drawn from stand-in answers.

const caller = vi.hoisted((): { principal: unknown } => ({ principal: undefined }));
const stock = vi.hoisted(() => ({
  listStockValuationChecks: vi.fn(),
  readStockValuationHistory: vi.fn(),
  readMonthStockValue: vi.fn(),
  recordStockValuation: vi.fn(),
  reviseStockValuation: vi.fn(),
}));
const tally = vi.hoisted(() => ({ readTallyWorkCounts: vi.fn(), readTallyLastRead: vi.fn() }));

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
  usePathname: () => '/finance/stock-valuation',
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
vi.mock('../../../../actions/stock-valuation', () => stock);
vi.mock('../../../../actions/reconciliation', () => tally);

const { default: MonthsPage } = await import('./page');
const { default: FormPage } = await import('./new/page');

const READS: PermissionGrant[] = [
  { key: 'finance.recon.write', scope: 'entity' },
  { key: 'finance.cost.read', scope: 'entity' },
];
const RECORDS: PermissionGrant[] = [...READS, { key: 'inventory.stock.read', scope: 'entity' }];
function as(permissions: PermissionGrant[]): void {
  caller.principal = { id: newId(), kind: 'user', entityIds: [1], permissions };
}
const ok = <T,>(data: T) => Promise.resolve({ ok: true, data });
const check = (over: Partial<StockValuationCheckDto>): StockValuationCheckDto => ({
  id: newId(),
  entityId: 1,
  month: '2025-10',
  monthEnd: '2025-10-31',
  version: 1,
  bosValue: '4718600.00',
  tallyValue: '4712350.00',
  tallySource: 'entered',
  difference: '6250.00',
  note: 'Two pumps were billed a day late.',
  reviseReason: null,
  recordedAt: '2025-11-02T06:00:00.000Z',
  recordedByName: 'Lata Soni',
  ...over,
});
const months = async (query: Record<string, string> = {}) =>
  pageMarkup(await MonthsPage({ searchParams: Promise.resolve(query) }));
const form = async (query: Record<string, string> = {}) =>
  pageMarkup(await FormPage({ searchParams: Promise.resolve(query) }));
const toRecord = (count: number, oldest: string | null) => {
  tally.readTallyWorkCounts.mockReturnValue(
    ok({
      entityId: 1,
      toMatch: 0,
      heldChecks: 0,
      monthsToRecord: { months: count, oldest },
      matched: 0,
    }),
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  as(RECORDS);
  toRecord(1, '2025-11');
  tally.readTallyLastRead.mockReturnValue(ok({ entityId: 1, lastReadAt: null, book: null }));
  stock.listStockValuationChecks.mockReturnValue(ok({ items: [check({})], nextCursor: null }));
  stock.readStockValuationHistory.mockReturnValue(
    ok({ entityId: 1, month: '2025-10', versions: [] }),
  );
});

describe('the months of the stock', () => {
  it('asks for the month still to record, and says how the others stand', async () => {
    stock.listStockValuationChecks.mockReturnValue(
      ok({
        items: [
          check({}),
          check({ month: '2025-09', tallyValue: '4718600.00', note: null }),
          check({ month: '2025-08', tallyValue: '4744100.00', note: null }),
        ],
        nextCursor: null,
      }),
    );
    const page = await months();
    expect(page).toContain('November 2025 is not recorded yet');
    expect(page).toContain('href="/finance/stock-valuation/new?month=2025-11"');
    expect(page).toContain('₹6,250.00');
    expect(page).toContain('more here');
    expect(page).toContain('Agrees');
    expect(page).toContain('None needed');
    expect(page).toContain('₹25,500.00');
    expect(page).toContain('less here');
    expect(page).toContain('No reason noted');
    // The time may go below its date, so it never pushes the table wide.
    expect(page).toMatch(/Recorded <time dateTime="[^"]+"><span class="whitespace-nowrap">/);
  });

  it('names who records it to a person who may not, and nothing when none waits', async () => {
    as(READS);
    const page = await months();
    expect(page).toContain('A person who sees the stock records it');
    expect(page).not.toContain('/new');
    toRecord(3, '2025-09');
    expect(await months()).toContain('2 later months wait too.');
    toRecord(0, null);
    expect(await months()).not.toContain('is not recorded yet');
  });

  it('is calm with no month, and keeps the tabs when they did not load', async () => {
    stock.listStockValuationChecks.mockReturnValue(ok({ items: [], nextCursor: null }));
    expect(await months()).toContain('No month is recorded yet');
    stock.listStockValuationChecks.mockResolvedValue({ ok: false, error: 'internal' });
    const failed = await months();
    expect(failed).toContain('The months did not load');
    expect(failed).toContain('To match');
  });

  it('opens a month with its figures, who recorded each version and why', async () => {
    stock.readStockValuationHistory.mockReturnValue(
      ok({
        entityId: 1,
        month: '2025-10',
        versions: [
          check({ version: 2, reviseReason: 'Figure retyped', recordedByName: null }),
          check({ tallyValue: '4700000.00', note: null }),
        ],
      }),
    );
    const page = await months({ month: '2025-10' });
    expect(page).toContain('October 2025');
    expect(page).toContain('₹6,250.00 more here');
    expect(page).toContain('Two pumps were billed a day late.');
    expect(page).toContain('Corrected by a former member of staff');
    expect(page).toContain('Figure retyped');
    expect(page).toContain('Recorded by Lata Soni');
    expect(page).toContain('Correct figures');
    as(READS);
    expect(await months({ month: '2025-10' })).not.toContain('Correct figures');
  });

  it('says that a month has no record, and that one is not over yet', async () => {
    const page = await months({ month: '2025-10' });
    expect(page).toContain('This month is not recorded yet');
    expect(page).toContain('href="/finance/stock-valuation/new?month=2025-10"');
    const later = await months({ month: '2999-01' });
    expect(later).toContain('It can be recorded once the month has ended.');
    expect(later).not.toContain('/new');
  });
});

describe('the form of a month', () => {
  beforeEach(() => {
    stock.readMonthStockValue.mockReturnValue(
      ok({
        entityId: 1,
        month: '2025-11',
        monthEnd: '2025-11-30',
        bosValue: '4862400.00',
        recorded: false,
      }),
    );
  });

  it('opens on the oldest month still to record, before our own value is added up', async () => {
    // The page does not wait for it: a figure that never comes keeps nothing else away.
    stock.readMonthStockValue.mockReturnValue(new Promise(() => undefined));
    const page = await form();
    expect(stock.readMonthStockValue).toHaveBeenCalledWith({ entityId: 1, month: '2025-11' });
    expect(page).toContain('Record November 2025');
    expect(page).toContain(
      'Shakti Supreme, as on <span class="whitespace-nowrap">30-11-2025</span>.',
    );
    expect(page).toContain('Being added up');
    expect(page).toContain('Not typed yet');
    expect(page).not.toContain('Why it is being corrected');
  });

  it('corrects a month that is recorded, and does not work its value out again', async () => {
    stock.readStockValuationHistory.mockReturnValue(
      ok({ entityId: 1, month: '2025-10', versions: [check({ version: 2 })] }),
    );
    const page = await form({ month: '2025-10' });
    expect(page).toContain('Correct October 2025');
    expect(page).toContain('Why it is being corrected');
    expect(page).toContain('value="4712350.00"');
    expect(page).toContain('href="/finance/stock-valuation?month=2025-10"');
    expect(stock.readMonthStockValue).not.toHaveBeenCalled();
  });

  it('is not there for a person who does not read the stock, and says when it did not load', async () => {
    stock.readStockValuationHistory.mockResolvedValue({ ok: false, error: 'internal' });
    expect(await form()).toContain('The month did not load');
    as(READS);
    await expect(form()).rejects.toThrow('not found');
  });
});
