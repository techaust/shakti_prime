// @vitest-environment jsdom
import {
  PersonDto,
  TeamOptionsDto,
  UserDto,
  type LeftSignInDto,
  type PersonRowDto,
  type UserPageDto,
} from '@shakti/contracts';
import { useState, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  button,
  choose,
  click,
  field,
  mount,
  select,
  settled,
  type,
  unmount,
} from '../../testing/mount';
import { ReactivateQuestion } from '../leaving/reactivate-question';
import { SuspendQuestion } from '../leaving/suspend-question';
import { askBeforeLeaving } from '../screens/unsaved';
import { InviteForm } from './invite-form';
import { PeopleTable } from './people-table';
import { PersonQuestion } from './person-question';
import { PersonScreen } from './person-screen';
import { RolesForm } from './roles-form';

const countOpenLeads = vi.hoisted(() => vi.fn());
const listTeamOptions = vi.hoisted(() => vi.fn());
vi.mock('../../actions/teams', () => ({ countOpenLeads, listTeamOptions }));
const actions = vi.hoisted(() => ({
  setUserRoles: vi.fn(),
  inviteUser: vi.fn(),
  listUsers: vi.fn(),
  reactivateUser: vi.fn(),
  resetTwoFactor: vi.fn(),
  suspendUser: vi.fn(),
  clearSignInLock: vi.fn(),
}));
vi.mock('../../actions/admin', () => actions);
vi.mock('../../actions/field', () => ({}));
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
  left: false,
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

describe('a form that is saved and still stands until the next page is here', () => {
  const companies = [{ id: 1, name: 'Shakti Supreme' }];
  const teamOptions = TeamOptionsDto.parse({
    teams: [],
    rolesNeedingTeam: [],
    rolesNeedingTarget: [],
  });
  /** A company chosen at the top, as the switcher does it: held while something is unsaved. */
  const chosen = async () => {
    const go = vi.fn();
    askBeforeLeaving(go);
    await settled();
    return go;
  };

  it('lets a company be chosen at once after roles are saved, and sends them once', async () => {
    countOpenLeads.mockResolvedValue({ ok: true, data: [] });
    actions.setUserRoles.mockResolvedValue({ ok: true, data: user });
    await mount(
      <RolesForm
        user={user}
        companies={[...companies, { id: 2, name: 'Shakti Motor Pumps' }]}
        roleKeys={['accounts']}
        teamOptions={teamOptions}
      />,
    );
    await choose(select('change-role-2'), '');
    expect(await chosen()).not.toHaveBeenCalled();
    await vi.waitFor(() => {
      expect(text()).toContain('Leave without saving?');
    });
    await click(button('Keep editing'));
    await click(button('Save roles'));
    await settled();
    expect(router.push).toHaveBeenLastCalledWith(`/admin/users/${user.id}`);
    // The router has not brought the person's page yet.
    expect(text()).toContain('Change roles for Asha Devi');
    expect(await chosen()).toHaveBeenCalledOnce();
    expect(text()).not.toContain('Leave without saving?');
    expect(text()).not.toContain('1 change not saved');
    await click(button('Save roles'));
    expect(actions.setUserRoles).toHaveBeenCalledOnce();
  });

  it('sends what it was opened with, and says what another save changed before sending again', async () => {
    countOpenLeads.mockResolvedValue({ ok: true, data: [] });
    const now = [{ entityId: 1, roleKey: 'accounts' as const, teamId: null }];
    actions.setUserRoles.mockReset();
    actions.setUserRoles
      .mockResolvedValueOnce({ ok: false, error: 'user_roles_changed_meanwhile' })
      .mockResolvedValueOnce({ ok: true, data: user });
    actions.listUsers.mockResolvedValue({
      ok: true,
      data: { items: [{ ...user, entityRoles: now }], nextCursor: null },
    });
    await mount(
      <RolesForm
        user={user}
        companies={[...companies, { id: 2, name: 'Shakti Motor Pumps' }]}
        roleKeys={['accounts', 'store_manager']}
        teamOptions={teamOptions}
      />,
    );
    await choose(select('change-role-1'), 'store_manager');
    await click(button('Save roles'));
    await settled();
    expect(actions.setUserRoles.mock.calls[0]?.[0]).toMatchObject({ rolesRead: user.entityRoles });
    expect(text()).toContain('Changed while this was open');
    expect(text()).toContain('Shakti Motor Pumps: before, Accounts, no team. Now, no access.');
    // What was chosen here stays, and what was left alone follows the change.
    expect(select('change-role-1').value).toBe('store_manager');
    expect(select('change-role-2').value).toBe('');

    await click(button('Save roles'));
    await settled();
    expect(actions.setUserRoles.mock.calls[1]?.[0]).toMatchObject({
      rolesRead: now,
      entityRoles: [{ entityId: 1, roleKey: 'store_manager' }],
    });
  });

  it('does so after an invitation too, and sends no second one', async () => {
    actions.inviteUser.mockReset();
    actions.inviteUser.mockResolvedValue({ ok: true, data: user });
    await mount(
      <InviteForm companies={companies} roleKeys={['accounts']} teamOptions={teamOptions} />,
    );
    await type(field('invite-name'), 'Asha Devi');
    await type(field('invite-email'), 'asha@shakti.test');
    await choose(select('invite-role-1'), 'accounts');
    await click(button('Send invitation'));
    await settled();
    expect(router.push).toHaveBeenLastCalledWith('/admin/users');
    expect(await chosen()).toHaveBeenCalledOnce();
    await click(button('Send invitation'));
    expect(actions.inviteUser).toHaveBeenCalledOnce();
  });
});

/** The question in the page, once its code has come. */
async function asked(node: ReactNode, title: string): Promise<void> {
  await mount(node);
  await vi.waitFor(async () => {
    await settled();
    expect(text()).toContain(title);
  });
}
const shared = { returnFocusTo: () => [], onDone: vi.fn(), onClose: vi.fn() };

describe('opening the sign-in of somebody again (M1)', () => {
  it('tells of the way in of somebody who has no password, and that HR puts back who left', async () => {
    await asked(
      <ReactivateQuestion {...shared} userId={user.id} name="Asha Devi" left />,
      'Reactivate Asha Devi?',
    );
    expect(text()).toContain('If they never set a password, send them the invitation again.');
    expect(text()).toContain('ask HR to put them back on the staff list too');
    actions.reactivateUser.mockResolvedValue({ ok: true, data: { ...user, status: 'invited' } });
    await click(button('Reactivate'));
    expect(actions.reactivateUser.mock.calls[0]?.[0]).toEqual({ userId: user.id });
    await settled();
    expect(shared.onDone).toHaveBeenCalled();
  });

  it('says nothing of leaving to anybody else', async () => {
    await asked(
      <ReactivateQuestion {...shared} userId={user.id} name="Asha Devi" />,
      'Reactivate Asha Devi?',
    );
    expect(text()).not.toContain('ask HR');
  });
});

describe('suspending a person', () => {
  const suspend = async (onStaffElsewhere?: boolean) => {
    actions.suspendUser.mockReset();
    actions.suspendUser.mockResolvedValue({ ok: true, data: user });
    await asked(
      <SuspendQuestion
        {...shared}
        userId={user.id}
        name="Asha Devi"
        onStaffElsewhere={onStaffElsewhere}
      />,
      'Suspend Asha Devi?',
    );
    await click(button('Suspend'));
    return actions.suspendUser.mock.calls[0]?.[0] as unknown;
  };

  it('sends what the page said of somebody who left, and nothing of the kind of anybody else', async () => {
    expect(await suspend(false)).toEqual({ userId: user.id, seen: { onStaffElsewhere: false } });
    await unmount();
    expect(await suspend()).toEqual({ userId: user.id });
  });

  /** Opens the question from the person's own page and presses it: what is sent. */
  const fromThePage = async (leftSignIn: LeftSignInDto | null) => {
    actions.suspendUser.mockReset();
    actions.suspendUser.mockResolvedValue({ ok: true, data: user });
    await mount(
      <PersonScreen
        person={PersonDto.parse({ user, needs: [], leftSignIn, openLeads: [] })}
        selfId={id(7)}
        companies={[
          { id: 1, name: 'Shakti Supreme' },
          { id: 2, name: 'Shakti Motor Pumps' },
        ]}
        teamOptions={TeamOptionsDto.parse({
          teams: [],
          rolesNeedingTeam: [],
          rolesNeedingTarget: [],
        })}
        sessions={{ data: [], failure: undefined }}
        currentSessionId={undefined}
        phones={undefined}
        standing={undefined}
        links={{}}
        now="2026-12-24T05:30:00.000Z"
        canOpenRoles
      />,
    );
    await click(button('Suspend'));
    await vi.waitFor(async () => {
      await settled();
      expect(text()).toContain('Suspend Asha Devi?');
    });
    const question = document.querySelector('[role="alertdialog"]');
    if (question === null) throw new Error('no question');
    await click(button('Suspend', question));
    return actions.suspendUser.mock.calls[0]?.[0] as unknown;
  };

  it('sends from their own page what that page showed, so whoever HR put back since is not suspended', async () => {
    const left: LeftSignInDto = {
      userId: user.id,
      name: 'Asha Devi',
      companies: [{ entityId: 1, roleKey: 'accounts', employeeId: id(8), leftOn: '2026-12-01' }],
      onStaffElsewhere: false,
      takenOff: false,
      canChangeAccess: true,
    };
    expect(await fromThePage(left)).toEqual({
      userId: user.id,
      seen: { onStaffElsewhere: false },
    });
  });
});

describe('sending an invitation again', () => {
  it('invites them as they were, so that no role or team of theirs is changed', async () => {
    actions.inviteUser.mockResolvedValue({ ok: true, data: { ...user, alreadyInvited: true } });
    await asked(
      <PersonQuestion {...shared} act="inviteAgain" user={{ ...user, status: 'invited' }} />,
      'Send Asha Devi the invitation again?',
    );
    expect(text()).toContain('A new email goes to asha@shakti.test');
    await click(button('Send invitation'));
    expect(actions.inviteUser.mock.calls[0]?.[0]).toEqual({
      email: user.email,
      displayName: 'Asha Devi',
      entityRoles: [
        { entityId: 1, roleKey: 'accounts' },
        { entityId: 2, roleKey: 'accounts' },
      ],
    });
  });
});

describe('the list read again', () => {
  const row = (n: number, over: Partial<PersonRowDto> = {}): PersonRowDto => ({
    ...user,
    id: id(n),
    displayName: `Person ${String(n)}`,
    needs: [],
    ...over,
  });
  /** The list, and the page read again: a colleague or an act above it changed somebody. */
  function Page({ first, then }: { first: UserPageDto; then: UserPageDto }) {
    const [initial, setInitial] = useState(first);
    return (
      <>
        <button
          onClick={() => {
            setInitial(then);
          }}
        >
          Read again
        </button>
        <PeopleTable
          view="all"
          filters={{}}
          initial={initial}
          selfId={id(99)}
          companyNames={{ 1: 'Shakti Supreme', 2: 'Shakti Motor Pumps' }}
          teamNames={{}}
        />
      </>
    );
  }

  it('starts again after an act, so that no row added before says what is no longer so', async () => {
    actions.listUsers.mockResolvedValue({ ok: true, data: { items: [row(2)], nextCursor: null } });
    await mount(
      <Page
        first={{ items: [row(1)], nextCursor: 'more' }}
        then={{ items: [row(1, { status: 'suspended' })], nextCursor: 'more' }}
      />,
    );
    await click(button('Load more'));
    await settled();
    expect(text()).toContain('Person 2');
    await click(button('Read again'));
    expect(text()).toContain('Suspended');
    expect(text()).not.toContain('Person 2');
    expect(button('Load more')).toBeDefined();
  });
});
