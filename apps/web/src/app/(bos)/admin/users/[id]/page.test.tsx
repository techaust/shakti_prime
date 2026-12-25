import { UserDto, type LeftSignInDto } from '@shakti/contracts';
import { createTranslator } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../../../../messages/en.json';

// What the page of one person reads before it is drawn; what it draws is in
// `components/users/people.test.tsx`.
vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: 'users') =>
    Promise.resolve(createTranslator({ locale: 'en', messages: en, namespace })),
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
}));
const reads = vi.hoisted(() => ({
  readUser: vi.fn(),
  listUserSessions: vi.fn(),
  listMobileDevices: vi.fn(),
  readPersonStanding: vi.fn(),
  listTeamOptions: vi.fn(),
}));
vi.mock('../../../../../actions/admin', () => reads);
vi.mock('../../../../../actions/field', () => reads);
vi.mock('../../../../../actions/hr', () => reads);
vi.mock('../../../../../actions/teams', () => reads);
vi.mock('../../../../../auth/current-principal', () => ({
  currentSignInId: () => Promise.resolve(undefined),
}));
vi.mock('../../../../../components/users/person-screen', () => ({ PersonScreen: () => null }));
vi.mock('../../../../../components/users/person-forms', () => ({ RolesForm: () => null }));
const id = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, '0')}`;
vi.mock('../../../../../screens/access', async (original) => ({
  ...(await original<object>()),
  screenAccess: () =>
    Promise.resolve({
      principal: { id: id(7), kind: 'user', roleKey: 'executive', entityIds: [1], permissions: [] },
      access: { name: 'A person', entities: [{ entityId: 1, entityName: 'Shakti Supreme' }] },
      can: () => false,
    }),
}));

const { default: PersonPage } = await import('./page');

const user = UserDto.parse({
  id: id(1),
  email: 'asha@shakti.test',
  displayName: 'Asha Devi',
  phone: null,
  status: 'active',
  left: false,
  theme: 'system',
  twoFactorEnabled: false,
  lastLoginAt: null,
  entityRoles: [{ entityId: 1, roleKey: 'accounts', teamId: null }],
  canChangeAccess: true,
  updatedAt: '2026-12-21T03:42:00.000Z',
});
const LEFT: LeftSignInDto = {
  userId: user.id,
  name: 'Asha Devi',
  companies: [{ entityId: 1, roleKey: 'accounts', employeeId: id(8), leftOn: '2026-12-01' }],
  onStaffElsewhere: false,
  takenOff: false,
  canChangeAccess: true,
};
const ok = <T,>(data: T) => ({ ok: true, data });
const STANDING = { openLeads: [{ entityId: 1, count: 4 }] };

/** What the page is drawn with, of a person who stands so. */
async function drawn(over: Partial<UserDto>, leftSignIn: LeftSignInDto | null = null) {
  reads.readUser.mockResolvedValue(
    ok({ user: { ...user, ...over }, needs: [], leftSignIn, openLeads: [] }),
  );
  const page = await PersonPage({
    params: Promise.resolve({ id: user.id }),
    searchParams: Promise.resolve({}),
  });
  // `DrawnFor` stands round it.
  return (page as { props: { children: { props: { standing?: unknown } } } }).props.children.props;
}

beforeEach(() => {
  vi.clearAllMocks();
  reads.listTeamOptions.mockResolvedValue(
    ok({ teams: [], rolesNeedingTeam: [], rolesNeedingTarget: [] }),
  );
  reads.listUserSessions.mockResolvedValue(ok([]));
  reads.readPersonStanding.mockResolvedValue(ok(STANDING));
});

describe('what still stands in the name of a person, on their own page', () => {
  it('is read and drawn of whoever has left or is suspended', async () => {
    for (const [over, leftSignIn] of [
      [{}, LEFT],
      [{ status: 'offboarded', left: true }, null],
      [{ status: 'suspended' }, null],
    ] as const) {
      const { standing } = await drawn(over, leftSignIn);
      expect(reads.readPersonStanding).toHaveBeenLastCalledWith({ userId: user.id });
      expect(standing).toMatchObject({ data: STANDING });
    }
    expect(reads.readPersonStanding).toHaveBeenCalledTimes(3);
  });

  it('is not asked of somebody at work, whose own work it is', async () => {
    expect((await drawn({})).standing).toBeUndefined();
    expect(reads.readPersonStanding).not.toHaveBeenCalled();
  });
});
