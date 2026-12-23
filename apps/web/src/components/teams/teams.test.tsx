import {
  TeamOptionsDto,
  TeamsScreenDto,
  type EntityRoleDto,
  type OpenLeadsDto,
} from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { RoleChoices } from '../../screens/user-roles';
import { TeamQueues } from '../calling/team-queues';
import { TargetsScreen } from '../targets/targets-screen';
import { RolesField } from '../users/roles-field';
import { TeamsScreen } from './teams-screen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../actions/targets', () => ({ setTarget: vi.fn() }));
// The page's actions reach the server; nothing here presses a button.
vi.mock('../../actions/teams', () => ({
  archiveTeam: vi.fn(),
  createTeam: vi.fn(),
  listTeamPeople: vi.fn(),
  loadTeams: vi.fn(),
  renameTeam: vi.fn(),
}));

const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const COMPANIES = [
  { id: 1, name: 'Shakti Supreme' },
  { id: 2, name: 'Shakti Motor Pumps' },
];
const NAMES = { 1: 'Shakti Supreme', 2: 'Shakti Motor Pumps' };

const render = (node: React.ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en}>
      {node}
    </NextIntlClientProvider>,
  );

describe('Admin › Teams', () => {
  const screen = (data: Partial<TeamsScreenDto>) =>
    render(
      <TeamsScreen
        initial={TeamsScreenDto.parse({ teams: [], withoutTeam: [], ...data })}
        companies={COMPANIES}
        companyNames={NAMES}
      />,
    );
  const team = { entityId: 1, archivedAt: null, leads: ['Lead person'], people: 3 };

  it('says what a team does when there is none yet', () => {
    const html = screen({});
    expect(html).toContain('A team lets its team lead see the team');
    expect(html).not.toContain('need a team');
  });

  it('names who has no team, by what it costs them, each a link to their row', () => {
    const html = screen({
      withoutTeam: [
        {
          userId: id(1),
          displayName: 'Lead without',
          entityId: 1,
          roleKey: 'sales_team_lead',
          gap: 'sees_own_work',
        },
        {
          userId: id(2),
          displayName: 'Caller without',
          entityId: 2,
          roleKey: 'tele_caller_cc',
          gap: 'no_target',
        },
      ],
    });
    expect(html).toContain('2 people need a team');
    expect(html).toContain(`href="/admin/users?person=${id(1)}"`);
    expect(html.indexOf('see only their own work')).toBeLessThan(html.indexOf('Lead without'));
    expect(html.indexOf('No target can be set')).toBeLessThan(html.indexOf('Caller without'));
  });

  it('offers a change of a live team only, and says that an archived one is archived', () => {
    const html = screen({
      teams: [
        { ...team, id: id(3), name: 'North' },
        {
          ...team,
          id: id(4),
          name: 'Old',
          archivedAt: '2026-12-23T04:30:00.000Z',
          leads: [],
          people: 0,
        },
      ],
    });
    expect(html).toContain('Actions for North');
    expect(html).not.toContain('Actions for Old');
    expect(html).toContain('3 people in North');
    expect(html).toContain('No team lead');
    expect(html).toContain('Archived');
  });
});

describe('an empty screen that needs a team', () => {
  const queues = (inTeam: boolean) =>
    render(<TeamQueues rows={[]} companies={NAMES} showCompany={false} inTeam={inTeam} />);

  it('tells a team lead on Calling that they are in no team, when that is why', () => {
    expect(queues(false)).toContain('You are not in a team yet.');
    expect(queues(true)).not.toContain('You are not in a team yet.');
  });

  it('says on Targets what the viewer can do about it', () => {
    const starts = { day: '2026-12-23', week: '2026-12-21', month: '2026-12-01' };
    const targets = (nobody: 'make_team' | 'ask_executive' | 'not_in_team') =>
      render(
        <TargetsScreen
          data={{
            entityId: 1,
            subjects: [],
            current: [],
            history: [],
            periodStarts: starts,
            nextStarts: starts,
          }}
          nobody={nobody}
        />,
      );
    expect(targets('make_team')).toContain('href="/admin/teams"');
    expect(targets('ask_executive')).toContain('Ask an Executive to make a team');
    expect(targets('ask_executive')).not.toContain('/admin/teams');
    expect(targets('not_in_team')).toContain('You are not in a team yet.');
  });
});

describe('the team in the invitation and Change roles', () => {
  const TEAM = { id: id(5), entityId: 1, name: 'North', archivedAt: null };
  const OPTIONS = TeamOptionsDto.parse({
    teams: [
      TEAM,
      { ...TEAM, id: id(6), name: 'Closed one', archivedAt: '2026-12-23T04:30:00.000Z' },
      { ...TEAM, id: id(7), entityId: 2, name: 'Pumps' },
    ],
    rolesNeedingTeam: ['sales_team_lead'],
  });
  const field = (
    choices: RoleChoices,
    more: { current?: EntityRoleDto[]; openLeads?: OpenLeadsDto[]; options?: TeamOptionsDto } = {},
  ) =>
    render(
      <RolesField
        idPrefix="t"
        companies={COMPANIES}
        roleKeys={['sales_team_lead', 'accounts']}
        teamOptions={more.options ?? OPTIONS}
        current={more.current ?? []}
        openLeads={more.openLeads}
        choices={choices}
        onChange={() => undefined}
      />,
    );
  const lead = (teamId: string) => ({ 1: { roleKey: 'sales_team_lead', teamId } });

  it('asks for a team only where there is a role, and offers that company’s live teams', () => {
    const html = field(lead(''));
    expect(html).toContain('Team in Shakti Supreme');
    expect(html).not.toContain('Team in Shakti Motor Pumps');
    expect(html).toContain('North');
    expect(html).not.toContain('Closed one');
    expect(html).not.toContain('Pumps</option>');
    expect(html).toContain('Without a team, this person sees only their own work.');
  });

  it('says where a team is made when the company has none', () => {
    const html = field(lead(''), { options: { teams: [], rolesNeedingTeam: [] } });
    expect(html).toContain('Add one on the Teams page first.');
  });

  it('says how many open leads go along, and warns when nobody will see them', () => {
    const current: EntityRoleDto[] = [{ entityId: 1, roleKey: 'sales_team_lead', teamId: TEAM.id }];
    const leaves = field(lead(''), { current, openLeads: [{ entityId: 1, openLeads: 4 }] });
    expect(leaves).toContain('Their 4 open leads');
    expect(leaves).toContain('No team lead will see this work.');
    expect(leaves).toContain('Without a team, this person sees only their own work.');
    expect(field(lead(''), { current })).toContain('Their leads, customers and open tasks leave');

    const without: EntityRoleDto[] = [{ entityId: 1, roleKey: 'sales_team_lead', teamId: null }];
    expect(
      field(lead(TEAM.id), { current: without, openLeads: [{ entityId: 1, openLeads: 1 }] }),
    ).toContain('Their 1 open lead goes along');
  });
});
