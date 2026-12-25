import { newId, type HeldTallySnapshotDto, type PermissionGrant } from '@shakti/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pageMarkup } from '../../../screens/render-page';

// The daily checks and one check, drawn from stand-in answers: a check's records come before the
// step that marks them removed, and the step is not there without them.

const caller = vi.hoisted((): { principal: unknown } => ({ principal: undefined }));
const checks = vi.hoisted(() => ({
  listHeldTallySnapshots: vi.fn(),
  listHeldTallyVouchers: vi.fn(),
  confirmTallySnapshot: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
  usePathname: () => '/tally-checks',
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next-intl/server', async () => (await import('../../../screens/render-page')).serverWords);
vi.mock('../../../auth/current-principal', () => ({
  currentSession: () =>
    Promise.resolve({
      principal: caller.principal,
      access: {
        entities: [
          { entityId: 1, entityName: 'Shakti Supreme' },
          { entityId: 3, entityName: 'Agro Solar Hub' },
        ],
      },
    }),
}));
const elsewhere = vi.hoisted(() => ({ findRecordElsewhere: vi.fn() }));
vi.mock('../../../actions/record-place', () => elsewhere);
vi.mock('../../../actions/tally', () => checks);
vi.mock('../../../actions/reconciliation', () => ({
  readTallyWorkCounts: () => Promise.resolve({ ok: false, error: 'internal' }),
  readTallyLastRead: () =>
    Promise.resolve({ ok: true, data: { entityId: 1, lastReadAt: null, book: null } }),
}));

const { default: ListPage } = await import('./page');
const { default: CheckPage } = await import('./[snapshotId]/page');

const GRANTS: PermissionGrant[] = [
  { key: 'finance.recon.write', scope: 'entity' },
  { key: 'crm.account.read', scope: 'entity' },
];
const ok = <T,>(data: T) => Promise.resolve({ ok: true, data });
const check: HeldTallySnapshotDto = {
  snapshotId: newId(),
  entityId: 1,
  tallyCompany: 'Books A',
  asOf: '2026-12-23T20:40:00Z',
  wouldRemove: 24,
  live: 1248,
  receivedAt: '2026-12-23T20:41:00Z',
};
const list = async (query: Record<string, string> = {}) =>
  pageMarkup(await ListPage({ searchParams: Promise.resolve(query) }));
const one = async (snapshotId = check.snapshotId, query: Record<string, string> = {}) =>
  pageMarkup(
    await CheckPage({
      params: Promise.resolve({ snapshotId }),
      searchParams: Promise.resolve(query),
    }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  caller.principal = { id: newId(), kind: 'user', entityIds: [1, 3], permissions: GRANTS };
  checks.listHeldTallySnapshots.mockReturnValue(ok([check]));
  elsewhere.findRecordElsewhere.mockReturnValue(ok(null));
});

describe('the daily checks', () => {
  it('says how many records are gone, and leads to them', async () => {
    const page = await list();
    expect(page).toContain('24 of 1,248 records are gone from Tally');
    expect(page).toContain('Books A in Tally');
    expect(page).toContain(`href="/tally-checks/${check.snapshotId}"`);
    expect(page).not.toContain('as removed');
    expect(page).toContain('Nothing has been read from Tally for Shakti Supreme yet.');
  });

  it('holds one company at a time', async () => {
    expect(await list({ company: '3' })).toContain('No daily check waits');
    checks.listHeldTallySnapshots.mockResolvedValue({ ok: false, error: 'internal' });
    expect(await list()).toContain('The daily checks did not load');
  });
});

describe('one daily check', () => {
  const orderId = newId();
  const record = {
    guid: 'g1',
    type: 'receipt' as const,
    voucherNo: 'RCT-0344',
    voucherDate: '2026-11-28',
    partyName: 'Asha Verma',
    order: { id: orderId, soNo: 'SO-1108' },
  };
  const answer = (items: unknown[], more: Record<string, unknown> = {}) =>
    ok({
      total: items.length,
      recordsMarked: 24,
      paymentsUndone: 1,
      mark: 'k'.repeat(43),
      items,
      nextCursor: null,
      ...more,
    });

  it('lists the records with what changes, then offers to mark them removed', async () => {
    checks.listHeldTallyVouchers.mockReturnValue(
      answer([
        record,
        { ...record, guid: 'g2', type: 'sales', voucherNo: 'INV-0842' },
        { ...record, guid: 'g3', order: null },
      ]),
    );
    const page = await one();
    expect(page).toContain('24 records are gone from Tally');
    expect(page).toContain('The other 1,224 records are still there.');
    expect(page).toContain('Look for these records in Tally first');
    expect(page).toContain(`href="/orders/1/${orderId}"`);
    expect(page).toContain('owes this again');
    expect(page).toContain('This invoice comes off');
    expect(page).toContain('No order was matched');
    expect(page).toContain('Mark 24 as removed');
    // Purchases, whose rates this reader may not see, are counted and not named.
    expect(page).toContain('21 more records are purchases or debit notes');
  });

  it('never offers the step when the records did not load', async () => {
    checks.listHeldTallyVouchers.mockResolvedValue({ ok: false, error: 'internal' });
    const page = await one();
    expect(page).toContain('The records of this check did not load');
    expect(page).not.toContain('as removed');
  });

  it('says that a check no longer waits, and opens none of another company', async () => {
    checks.listHeldTallyVouchers.mockResolvedValue({ ok: false, error: 'tally_snapshot_missing' });
    expect(await one(newId())).toContain('This check no longer waits');
    checks.listHeldTallyVouchers.mockReturnValue(answer([record]));
    expect(await one(check.snapshotId, { company: '3' })).toContain('This check no longer waits');
    // One of another of the person's companies is left to the screen that says whose it is.
    elsewhere.findRecordElsewhere.mockReturnValue(ok({ found: true, back: { entityId: 1 } }));
    await expect(one(check.snapshotId, { company: '3' })).rejects.toThrow('not found');
    await expect(one('nothing')).rejects.toThrow('not found');
  });
});
