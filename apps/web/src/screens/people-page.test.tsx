import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

// People, read by somebody who works in two companies while one is viewed. The access and the
// actions are stand-ins; what they answer on real Postgres is in `tests/actions.test.ts`.

const ok = (data: unknown) => () => Promise.resolve({ ok: true, data });

vi.mock('next-intl/server', () => ({
  getTranslations: () => Promise.resolve((key: string) => key),
}));
vi.mock('../components/companies/read-failed', () => ({ ReadFailed: () => null }));
vi.mock('../components/users/person-forms', () => ({ InviteForm: () => null }));
vi.mock('../components/users/people-screen', () => ({
  PeopleFrame: () => null,
  PeopleScreen: () => null,
}));
vi.mock('./access', () => ({
  companyNames: () => ({ 1: 'Shakti Supreme', 2: 'Shakti Motor Pumps' }),
  screenAccess: () =>
    Promise.resolve({
      principal: { id: '01990000-0000-7000-8000-00000000e001', entityIds: [2] },
      access: {},
      can: () => true,
    }),
  screenTitle: () => ({}),
}));
vi.mock('../actions/teams', () => ({ listTeamOptions: ok({ teams: [] }) }));
vi.mock('../actions/admin', () => ({
  countUsers: ok({ needsYou: 0 }),
  listUsers: ok({ items: [], nextCursor: null }),
  readUser: vi.fn(),
}));

const { default: PeoplePage } = await import('../app/(bos)/admin/users/page');

describe('People, while one of two companies is viewed', () => {
  it('names both to the list, whose own row holds both, and offers only the one viewed', async () => {
    const page = (await PeoplePage({ searchParams: Promise.resolve({}) })) as ReactElement<{
      companies: unknown;
      companyNames: unknown;
    }>;
    expect(page.props.companyNames).toEqual({ 1: 'Shakti Supreme', 2: 'Shakti Motor Pumps' });
    expect(page.props.companies).toEqual([{ id: 2, name: 'Shakti Motor Pumps' }]);
  });
});
