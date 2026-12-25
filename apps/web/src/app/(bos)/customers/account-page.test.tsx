import { newId } from '@shakti/contracts';
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { CustomerScreen } from '../../../components/customers/customer-screen';
import { ErasureWaitsLine } from '../../../components/privacy/erasure-waits-line';
import { DrawnFor } from '../../../components/shell/drawn-for';

// What a customer's page tells before anything else: that an erasure of one of its people waits
// for an open order. The answers are stand-ins; the read itself is proved on the database.

const reads = vi.hoisted(() => ({ loadCustomerHeader: vi.fn() }));

vi.mock('next/navigation', () => ({ notFound: vi.fn(), redirect: vi.fn(), useRouter: () => ({}) }));
vi.mock('next-intl/server', () => ({
  getTranslations: () => Promise.resolve((key: string) => key),
}));
vi.mock('../../../auth/current-principal', () => ({
  currentSession: () =>
    Promise.resolve({
      principal: {
        kind: 'user',
        entityIds: [1],
        permissions: [{ key: 'crm.account.read', scope: 'entity' }],
      },
      access: { entities: [{ entityId: 1, entityName: 'Shakti Supreme' }] },
    }),
}));
const failed = vi.hoisted(() => () => Promise.resolve({ ok: false, error: 'internal' }));
vi.mock('../../../actions/crm', () => ({ listTimeline: failed }));
vi.mock('../../../actions/customers', () => ({
  ...reads,
  loadCustomerOpen: failed,
  loadCustomerPeople: failed,
  loadCustomerSales: failed,
}));
vi.mock('../../../actions/documents', () => ({ loadCustomerDocuments: failed }));
vi.mock('../../../actions/project-board', () => ({ loadProjectPapers: failed }));
vi.mock('../../../actions/duplicates', () => ({ listAccountDuplicates: failed }));
vi.mock('../../../actions/projects', () => ({ accountProjects: failed }));
vi.mock('../../../actions/loans', () => ({ listAccountLoans: failed }));

const { default: AccountPage } = await import('./[accountId]/page');

describe('a customer’s page', () => {
  it.each([true, false])('hands on that an erasure waits for an order: %s', async (waits) => {
    const id = newId();
    const data = { entityId: 1, accountId: id, canEdit: false, erasureWaits: waits };
    reads.loadCustomerHeader.mockResolvedValue({ ok: true, data });
    const page = await AccountPage({
      params: Promise.resolve({ accountId: id }),
      searchParams: Promise.resolve({}),
    });
    expect(page.type).toBe(DrawnFor);
    const shown = (page.props as { children: ReactElement }).children;
    expect(shown.type).toBe(CustomerScreen);
    const { notice } = shown.props as Parameters<typeof CustomerScreen>[0];
    if (waits) expect(notice).toMatchObject({ type: ErasureWaitsLine });
    else expect(notice).toBeUndefined();
  });
});
