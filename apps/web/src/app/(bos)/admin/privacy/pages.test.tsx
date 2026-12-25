import { newId, type PermissionGrant, type PrivacyRequestDto } from '@shakti/contracts';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CopyChats } from '../../../../components/privacy/copy-chats';
import { ErasureAfter, ErasureBefore } from '../../../../components/privacy/erasure-told';
import { PrivacyCaseScreen } from '../../../../components/privacy/privacy-case-screen';
import { DrawnFor } from '../../../../components/shell/drawn-for';
import { FailedRead } from '../../../../components/integrations/failed-read';

// What a case's page hands to its screen when the records of an erasure can, and cannot, be read.
// The answers are stand-ins; the read itself is proved on the database.

const reads = vi.hoisted(() => ({
  getPrivacyRequest: vi.fn(),
  listPrivacyItems: vi.fn(),
  listPrivacyLeftOut: vi.fn(),
}));
const grants = vi.hoisted((): { permissions: PermissionGrant[] } => ({ permissions: [] }));

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
  redirect: vi.fn(),
  useRouter: () => ({}),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: () => Promise.resolve((key: string) => key),
}));
vi.mock('../../../../auth/current-principal', () => ({
  currentSession: () =>
    Promise.resolve({
      principal: { kind: 'user', entityIds: [1], permissions: grants.permissions },
      access: { entities: [{ entityId: 1, entityName: 'Shakti Supreme' }] },
    }),
}));
vi.mock('../../../../actions/privacy', () => reads);

const { default: PrivacyCasePage } = await import('./[id]/page');

const id = newId();
const READ = { key: 'privacy.read', scope: 'entity' } as const;
const WRITE = { key: 'privacy.write', scope: 'entity' } as const;
const request: Partial<PrivacyRequestDto> = {
  id,
  entityId: 1,
  kind: 'erasure',
  state: 'in_progress',
  erasedAt: null,
  erasure: null,
};
const read = { items: [], theirs: null };

async function page(query: Record<string, string> = {}) {
  const drawn = await PrivacyCasePage({
    params: Promise.resolve({ id }),
    searchParams: Promise.resolve({ company: '1', ...query }),
  });
  expect(drawn.type).toBe(DrawnFor);
  const shown = (drawn.props as { children: ReactElement }).children;
  expect(shown.type).toBe(PrivacyCaseScreen);
  return shown.props as Parameters<typeof PrivacyCaseScreen>[0];
}

beforeEach(() => {
  vi.clearAllMocks();
  grants.permissions = [READ, WRITE];
  reads.getPrivacyRequest.mockResolvedValue({ ok: true, data: request });
  reads.listPrivacyItems.mockResolvedValue({ ok: true, data: read });
  reads.listPrivacyLeftOut.mockResolvedValue({ ok: true, data: { chats: [] } });
});

describe('a case of an erasure', () => {
  it('hands on what was read, and what the case tells of it', async () => {
    const props = await page();
    expect(props.before).toBe(read);
    expect(props.told).toMatchObject({ type: ErasureBefore, props: { before: read } });
  });

  it('says that its records could not be read, never that there are none', async () => {
    reads.listPrivacyItems.mockResolvedValue({ ok: false, error: 'internal' });
    const props = await page();
    expect(props.before).toBeUndefined();
    expect(props.told).toBeNull();
  });

  it('lists what goes unasked only when that is asked for', async () => {
    await page();
    await page({ theirs: 'all' });
    expect(reads.listPrivacyItems.mock.calls).toEqual([
      [{ entityId: 1, requestId: id, theirs: false }],
      [{ entityId: 1, requestId: id, theirs: true }],
    ]);
  });

  it.each([
    [1, 1],
    [0, 0],
  ])('reads the records again after the erasure while %i of it waits', async (waits, times) => {
    const erasure = { erased: {}, kept: [], waiting: Array.from({ length: waits }, () => ({})) };
    const data = { ...request, erasedAt: '2026-11-26T05:00:00.000Z', erasure };
    reads.getPrivacyRequest.mockResolvedValue({ ok: true, data });
    const props = await page();
    expect(reads.listPrivacyItems).toHaveBeenCalledTimes(times);
    expect(props.before).toBe(waits === 0 ? undefined : read);
    expect(props.told).toMatchObject({ type: ErasureAfter });
  });

  it('reads no record for who may only read the case', async () => {
    grants.permissions = [READ];
    expect((await page()).before).toBeUndefined();
    expect(reads.listPrivacyItems).not.toHaveBeenCalled();
  });
});

describe('a case of a copy', () => {
  const subject = { kind: 'contact' as const, id: newId() };
  const access = { ...request, kind: 'access' as const, subject };

  it('hands on the chats nobody can tell are theirs, to who handles it alone', async () => {
    reads.getPrivacyRequest.mockResolvedValue({ ok: true, data: access });
    expect((await page()).told).toMatchObject({ type: CopyChats, props: { chats: [] } });
    expect(reads.listPrivacyLeftOut.mock.calls).toEqual([[{ entityId: 1, requestId: id }]]);
    expect(reads.listPrivacyItems).not.toHaveBeenCalled();
    grants.permissions = [READ];
    expect((await page()).told).toBeNull();
    expect(reads.listPrivacyLeftOut).toHaveBeenCalledTimes(1);
  });

  it('says that they could not be read, never that there are none', async () => {
    reads.getPrivacyRequest.mockResolvedValue({ ok: true, data: access });
    reads.listPrivacyLeftOut.mockResolvedValue({ ok: false, error: 'internal' });
    expect((await page()).told).toMatchObject({ type: FailedRead });
  });

  it.each([
    ['received', 'contact'],
    ['refused', 'contact'],
    ['in_progress', 'employee'],
  ])('asks about none while it is %s, for a subject of the kind %s', async (state, kind) => {
    const data = { ...access, state, subject: { ...subject, kind } };
    reads.getPrivacyRequest.mockResolvedValue({ ok: true, data });
    await page();
    expect(reads.listPrivacyLeftOut).not.toHaveBeenCalled();
  });
});
