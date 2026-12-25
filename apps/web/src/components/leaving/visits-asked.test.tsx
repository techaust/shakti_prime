// @vitest-environment jsdom
import {
  type RoleChangeDto,
  TeamOptionsDto,
  UserDto,
  type VisitInTheWayDto,
  type VisitsInTheWayDto,
} from '@shakti/contracts';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { button, choose, click, mount, select, settled, unmount } from '../../testing/mount';
import { ApproveLeave } from '../hr/leave-questions';
import { PeopleForm } from '../projects/people-form';
import { RolesForm } from '../users/roles-form';
import { LeftQuestion } from './left-question';

// The questions before a decision about a person name the visits it would leave without them, and
// send back what they named; a visit booked while a question stood open is refused, read again and
// named before the next press (docs/runs/phase7/fu-booked-and-away.md).

const hr = vi.hoisted(() => ({
  approveLeave: vi.fn(),
  rejectLeave: vi.fn(),
  readLeaveVisits: vi.fn(),
  deactivateEmployee: vi.fn(),
  readLastDayVisits: vi.fn(),
}));
const admin = vi.hoisted(() => ({ setUserRoles: vi.fn(), readRoleChange: vi.fn() }));
const projects = vi.hoisted(() => ({ assignProject: vi.fn(), readProjectLeaversVisits: vi.fn() }));
vi.mock('../../actions/hr', () => hr);
vi.mock('../../actions/admin', () => admin);
vi.mock('../../actions/projects', () => projects);
vi.mock('../../actions/project-board', () => ({ loadProjectStaff: vi.fn() }));
vi.mock('../../actions/teams', () => ({
  countOpenLeads: () => Promise.resolve({ ok: true, data: [] }),
  listTeamOptions: () =>
    Promise.resolve({
      ok: true,
      data: { teams: [], rolesNeedingTeam: [], rolesNeedingTarget: [] },
    }),
}));
vi.mock('../../actions/handover', () => ({
  listCallerProfiles: vi.fn(),
  reassignAllLeads: vi.fn(),
}));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/hr/leave',
}));

const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const visit = (n: number, over: Partial<VisitInTheWayDto> = {}): VisitInTheWayDto => ({
  id: id(n),
  entityId: 1,
  startsAt: `2026-12-${String(20 + n)}T04:30:00.000Z`,
  endsAt: `2026-12-${String(20 + n)}T05:30:00.000Z`,
  state: 'confirmed',
  customerName: n === 1 ? 'Kamla Devi' : 'Gita Bai',
  village: n === 1 ? 'Sikar' : null,
  ...over,
});
const seenOf = ({ visits, others }: VisitsInTheWayDto) => ({
  visits: visits.map((v) => ({ id: v.id, startsAt: v.startsAt })),
  others,
});
const NONE: VisitsInTheWayDto = { visits: [], others: 0 };
const ONE: VisitsInTheWayDto = { visits: [visit(1)], others: 0 };
const TWO: VisitsInTheWayDto = { visits: [visit(1), visit(2, { state: 'proposed' })], others: 1 };
const ok = (data: unknown) => ({ ok: true as const, data });
/** What the command answers when a visit was booked while the question stood open. */
const others = (error: string, now: VisitsInTheWayDto) => ({
  ok: false as const,
  error,
  asRead: { changed: ['visits'], by: null, at: null, now: seenOf(now) },
});
const text = () => document.body.textContent;
const question = () => {
  const found = document.querySelector('[role="alertdialog"], [role="dialog"]');
  if (found === null) throw new Error('no question is open');
  return found;
};
/** Waits for words that come with the question's code or its reading. */
const says = (words: string) =>
  vi.waitFor(async () => {
    await settled();
    expect(text()).toContain(words);
  });
const shown = async (node: ReactNode) => {
  await mount(node);
  await settled();
};

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(async () => {
  await settled();
  await unmount();
});

describe('approving leave with visits in its days', () => {
  const ask = (plans = false) =>
    shown(<ApproveLeave id={id(9)} person="Ravi" days={2} detail="Casual leave." plans={plans} />);

  it('names each visit as far as it may be read, counts the rest, and sends back what it named', async () => {
    hr.readLeaveVisits.mockResolvedValue(ok(TWO));
    hr.approveLeave.mockResolvedValue(ok({}));
    await ask();
    // Nothing is read for a question nobody asked.
    expect(hr.readLeaveVisits).not.toHaveBeenCalled();
    await click(button('Approve'));
    await says('3 visits are booked on these days.');
    expect(text()).toContain('Kamla Devi, Sikar: Mon 21-12-2026 at 10:00');
    expect(text()).toContain('Gita Bai: Tue 22-12-2026 at 10:00 (not confirmed yet)');
    expect(text()).toContain('1 more that you cannot open.');
    expect(text()).toContain('Ask whoever plans them to send somebody else.');
    expect(question().querySelector('a')).toBeNull();
    await click(button('Approve the leave', question()));
    await settled();
    expect(hr.approveLeave.mock.calls[0]?.[0]).toEqual({
      id: id(9),
      note: null,
      seen: seenOf(TWO),
    });
  });

  it('names a visit booked while it stood open before the approval goes through', async () => {
    hr.readLeaveVisits.mockResolvedValueOnce(ok(NONE)).mockResolvedValueOnce(ok(ONE));
    hr.approveLeave
      .mockResolvedValueOnce(others('visits_in_the_leave', ONE))
      .mockResolvedValueOnce(ok({}));
    await ask(true);
    await click(button('Approve'));
    await says('Approve 2 days of leave for Ravi?');
    expect(text()).not.toContain('booked on these days');
    await click(button('Approve the leave', question()));
    await says('1 visit is booked on these days.');
    expect(text()).toContain('so it is not approved yet');
    // Whoever plans visits opens it from here, and the question stays.
    const link = question().querySelector('a');
    expect(link?.getAttribute('href')).toBe(`/projects/schedule/1/${id(1)}/move`);
    expect(link?.getAttribute('target')).toBe('_blank');
    await click(button('Approve the leave', question()));
    await settled();
    expect(hr.approveLeave.mock.calls.map(([input]) => (input as { seen: unknown }).seen)).toEqual([
      seenOf(NONE),
      seenOf(ONE),
    ]);
  });

  it('says that the visits could not be read, and never that there are none', async () => {
    hr.readLeaveVisits.mockResolvedValue({ ok: false, error: 'internal' });
    await ask();
    await click(button('Approve'));
    await says('The visits in their name could not be read.');
  });
});

describe('a last day with visits after it', () => {
  it('names the visits after the day chosen', async () => {
    hr.readLastDayVisits.mockResolvedValue(ok(ONE));
    hr.deactivateEmployee.mockResolvedValue(ok({}));
    await shown(
      <LeftQuestion
        employeeId={id(9)}
        name="Ravi"
        leftOn="2026-12-19"
        facts={{
          leaving: { signIn: 'open', someoneTold: true },
          closesItself: true,
          standing: undefined,
          plans: false,
        }}
        companies={{ 1: 'First' }}
        returnFocusTo={() => []}
        onLinkSignIn={vi.fn()}
        onClose={vi.fn()}
        onDone={vi.fn()}
      />,
    );
    await says('1 visit after that day is in their name.');
    expect(hr.readLastDayVisits).toHaveBeenCalledWith({ id: id(9), leftOn: '2026-12-19' });
    await click(button('Change last day', question()));
    await settled();
    expect(hr.deactivateEmployee.mock.calls[0]?.[0]).toEqual({
      id: id(9),
      leftOn: '2026-12-19',
      seen: seenOf(ONE),
    });
  });
});

const nothing: RoleChangeDto['standing'] = {
  openLeads: [],
  projects: [],
  visits: [],
  chats: [],
  leaveToDecide: [],
  correctionsToDecide: [],
  claimsToDecide: [],
  teams: [],
};

describe('another role for somebody with work in their name', () => {
  const user = UserDto.parse({
    id: id(8),
    email: 'ravi@shakti.test',
    displayName: 'Ravi',
    phone: null,
    status: 'active',
    left: false,
    theme: 'system',
    twoFactorEnabled: false,
    lastLoginAt: null,
    entityRoles: [{ entityId: 1, roleKey: 'field_engineer', teamId: null }],
    canChangeAccess: true,
    updatedAt: '2026-12-21T03:42:00.000Z',
  });
  const roles = [{ entityId: 1, roleKey: 'accounts' }];
  const form = async () => {
    await shown(
      <RolesForm
        user={user}
        companies={[{ id: 1, name: 'First' }]}
        roleKeys={['field_engineer', 'accounts']}
        teamOptions={TeamOptionsDto.parse({
          teams: [],
          rolesNeedingTeam: [],
          rolesNeedingTarget: [],
        })}
        plans={false}
      />,
    );
    await choose(select('change-role-1'), 'accounts');
    await click(button('Save roles'));
    await settled();
  };

  it('saves at once where nothing stands that the role would close', async () => {
    admin.readRoleChange.mockResolvedValue(ok({ visits: NONE, standing: nothing }));
    admin.setUserRoles.mockResolvedValue(ok(user));
    await form();
    expect(admin.setUserRoles.mock.calls[0]?.[0]).toMatchObject({
      userId: user.id,
      entityRoles: roles,
      seen: seenOf(NONE),
    });
  });

  it('names the visits and the rest first, and saves nothing when the person goes back', async () => {
    const facts = {
      visits: ONE,
      standing: {
        ...nothing,
        projects: [{ entityId: 1, count: 2 }],
        chats: [{ entityId: 1, count: 1 }],
      },
    };
    admin.readRoleChange.mockResolvedValue(ok(facts));
    admin.setUserRoles.mockResolvedValue(ok(user));
    await form();
    await says('Change the roles of Ravi?');
    expect(text()).toContain('1 visit to come needs somebody else.');
    expect(text()).toContain('2 projects in progress: First');
    expect(text()).toContain('1 chat waiting for a reply: First');
    await click(button('Go back', question()));
    await settled();
    expect(admin.setUserRoles).not.toHaveBeenCalled();
    await click(button('Save roles'));
    await says('Change the roles of Ravi?');
    await click(button('Save roles', question()));
    await settled();
    expect(admin.setUserRoles.mock.calls[0]?.[0]).toMatchObject({ seen: seenOf(ONE) });
  });
});

describe('somebody taken off a project', () => {
  const RAVI = id(8);
  const form = () =>
    shown(
      <PeopleForm
        project={{ entityId: 1, id: id(7) }}
        staff={{
          people: [],
          more: false,
          visitDay: null,
          now: { owner: null, people: [{ id: RAVI, name: 'Ravi' }] },
        }}
        chosen={[{ id: RAVI, name: 'Ravi' }]}
        roles={{}}
        name="Kamla Devi, Sikar"
        back={{ href: '/projects', label: 'Kamla Devi, Sikar' }}
        plans
      />,
    );
  const takeOff = async () => {
    const box = document.querySelector<HTMLInputElement>('input[type="checkbox"]');
    if (box === null) throw new Error('nobody to take off');
    await click(box);
    await click(button('Save people'));
    await settled();
  };

  it('is asked about once they are booked on a visit of it, which stays theirs until given on', async () => {
    projects.readProjectLeaversVisits.mockResolvedValue(ok(ONE));
    projects.assignProject.mockResolvedValue(ok({}));
    await form();
    await takeOff();
    await says('Take Ravi off the project?');
    expect(projects.readProjectLeaversVisits).toHaveBeenCalledWith({
      entityId: 1,
      projectId: id(7),
      personIds: [RAVI],
    });
    expect(text()).toContain('It stays in their name until somebody else has it.');
    expect(projects.assignProject).not.toHaveBeenCalled();
    await click(button('Save people', question()));
    await settled();
    expect(projects.assignProject.mock.calls[0]?.[0]).toMatchObject({
      assigneeIds: [],
      seen: { owner: null, people: [{ id: RAVI, name: 'Ravi' }] },
      visits: seenOf(ONE),
    });
  });

  it('gives way to the form when a colleague changed the people meanwhile', async () => {
    projects.readProjectLeaversVisits.mockResolvedValue(ok(ONE));
    projects.assignProject.mockResolvedValue({
      ok: false,
      error: 'changed_since_read',
      asRead: {
        by: { kind: 'person', name: 'Asha' },
        at: null,
        changed: ['owner'],
        now: {
          owner: { id: id(9), name: 'Vikram' },
          people: [{ id: RAVI, name: 'Ravi' }],
        },
      },
    });
    await form();
    await takeOff();
    await click(button('Save people', question()));
    await settled();
    expect(text()).not.toContain('Take Ravi off the project?');
    await says('Vikram');
    // The next press names the visits anew, and is held to the people as they are now.
    projects.assignProject.mockResolvedValue(ok({}));
    await click(button('Save people'));
    await says('Take Ravi off the project?');
    await click(button('Save people', question()));
    await settled();
    expect(projects.assignProject.mock.calls[1]?.[0]).toMatchObject({
      ownerId: id(9),
      seen: { owner: { id: id(9), name: 'Vikram' } },
      visits: seenOf(ONE),
    });
  });

  it('is saved at once with no visit of theirs on it', async () => {
    projects.readProjectLeaversVisits.mockResolvedValue(ok(NONE));
    projects.assignProject.mockResolvedValue(ok({}));
    await form();
    await takeOff();
    expect(projects.assignProject.mock.calls[0]?.[0]).toMatchObject({ visits: seenOf(NONE) });
  });
});
