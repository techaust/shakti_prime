// @vitest-environment jsdom
import { TeamOptionsDto, UserDto } from '@shakti/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { button, choose, click, mount, select, settled, unmount } from '../../testing/mount';
import { PersonQuestion } from './person-question';
import { RolesForm } from './roles-form';

const countOpenLeads = vi.hoisted(() => vi.fn());
const listTeamOptions = vi.hoisted(() => vi.fn());
vi.mock('../../actions/teams', () => ({ countOpenLeads, listTeamOptions }));
vi.mock('../../actions/admin', () => ({
  setUserRoles: vi.fn(),
  reactivateUser: vi.fn(),
  resetTwoFactor: vi.fn(),
  suspendUser: vi.fn(),
  clearSignInLock: vi.fn(),
}));
const listCallerProfiles = vi.hoisted(() => vi.fn());
vi.mock('../../actions/handover', () => ({
  listCallerProfiles,
  reassignAllLeads: vi.fn(),
}));
const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/admin/users',
}));

const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const user = UserDto.parse({
  id: id(1),
  email: 'asha@shakti.test',
  displayName: 'Asha Devi',
  phone: null,
  status: 'active',
  theme: 'system',
  twoFactorEnabled: false,
  lastLoginAt: '2026-12-21T03:42:00.000Z',
  entityRoles: [
    { entityId: 1, roleKey: 'accounts', teamId: null },
    { entityId: 2, roleKey: 'accounts', teamId: null },
  ],
  canChangeAccess: true,
  updatedAt: '2026-12-21T03:42:00.000Z',
});
const text = () => document.body.textContent;

afterEach(async () => {
  await settled();
  await unmount();
});

describe('taking a person’s access to a company away (M2)', () => {
  it('says how many open leads stay with them there, and opens Move all leads for that company', async () => {
    const teamOptions = TeamOptionsDto.parse({
      teams: [],
      rolesNeedingTeam: [],
      rolesNeedingTarget: [],
    });
    // The page asks for the teams again as somebody comes back to it.
    listTeamOptions.mockResolvedValue({ ok: true, data: teamOptions });
    listCallerProfiles.mockResolvedValue({ ok: true, data: [] });
    countOpenLeads.mockResolvedValue({ ok: true, data: [{ entityId: 2, openLeads: 3 }] });
    await mount(
      <RolesForm
        user={user}
        companies={[
          { id: 1, name: 'Shakti Supreme' },
          { id: 2, name: 'Shakti Motor Pumps' },
        ]}
        roleKeys={['accounts']}
        teamOptions={teamOptions}
      />,
    );
    await settled();
    expect(text()).not.toContain('open leads in this company stay with them');
    // A company without leads has nothing to say.
    await choose(select('change-role-1'), '');
    expect(text()).not.toContain('stay with them');
    await choose(select('change-role-2'), '');
    expect(text()).toContain('Their 3 open leads in this company stay with them');
    await click(button('Move all leads'));
    await vi.waitFor(async () => {
      await settled();
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain('Asha Devi');
    });
    // The form under it is not sent by the dialog, and the choice is kept.
    expect(select('change-role-2').value).toBe('');
  });
});

describe('letting somebody work again (M1)', () => {
  const ask = async (lastLoginAt: string | null) => {
    await mount(
      <PersonQuestion
        act="reactivate"
        user={{ ...user, status: 'suspended', lastLoginAt }}
        returnFocusTo={() => []}
        onDone={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    await vi.waitFor(async () => {
      await settled();
      expect(text()).toContain('Let Asha Devi work again?');
    });
  };

  it('tells of the way in of somebody who never signed in, and never of a password they lack', async () => {
    await ask(null);
    expect(text()).toContain(en.users.reactivateDialog.neverSignedIn);
    expect(text()).not.toContain(en.users.reactivateDialog.intro);
  });

  it('tells everybody else that their own password still works', async () => {
    await ask(user.lastLoginAt);
    expect(text()).toContain(en.users.reactivateDialog.intro);
  });
});
