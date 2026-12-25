import {
  TeamOptionsDto,
  TeamsScreenDto,
  type EntityRoleDto,
  type OpenLeadsDto,
  type UserDto,
} from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { peopleHref } from '../../screens/people';
import type { RoleChoices } from '../../screens/user-roles';
import { CallersTable } from '../calling/team-queues';
import { TargetsScreen } from '../targets/targets-screen';
import { RolesField } from '../users/roles-field';
import { moveLeadsCompanies } from '../users/move-leads';
import { LeadsLeft } from './team-people-sheet';
import { TeamsScreen } from './teams-screen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../actions/targets', () => ({ setTarget: vi.fn() }));
// The page's actions reach the server; nothing here presses a button.
vi.mock('../../actions/admin', () => ({}));
vi.mock('../../actions/handover', () => ({}));
vi.mock('../../actions/teams', () => ({
  archiveTeam: vi.fn(),
  createTeam: vi.fn(),
  listTeamPeople: vi.fn(),
  loadTeams: vi.fn(),
  listTeamOptions: vi.fn(),
  countOpenLeads: vi.fn(),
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

const [FIRST, SECOND] = COMPANIES as [(typeof COMPANIES)[0], (typeof COMPANIES)[0]];
const teamsPage = (
  data: Partial<TeamsScreenDto>,
  { company = FIRST, companies = COMPANIES } = {},
) =>
  render(
    <TeamsScreen
      data={TeamsScreenDto.parse({ teams: [], withoutTeam: [], ...data })}
      company={company}
      companies={companies}
    />,
  );

describe('Admin › Teams', () => {
  const team = {
    entityId: 1,
    archivedAt: null,
    leads: [{ displayName: 'Lead person', invited: false }],
    people: 3,
    leadsLeft: 0,
  };

  it('says what a team does when there is none yet', () => {
    const html = teamsPage({});
    expect(html).toContain('A team lets its team lead see the team');
    expect(html).not.toContain('need a team');
  });

  it('names who has no team in the company shown, by what it costs them, each a link to their page', () => {
    const lead = {
      userId: id(1),
      displayName: 'Lead without',
      entityId: 1,
      roleKey: 'sales_team_lead',
      gap: 'sees_own_work',
    } as const;
    const caller = {
      userId: id(2),
      displayName: 'Caller without',
      entityId: 1,
      roleKey: 'tele_caller_cc',
      gap: 'no_target',
    } as const;
    const data = {
      withoutTeam: [lead, caller, { ...caller, userId: id(9), displayName: 'Other', entityId: 2 }],
    };
    const html = teamsPage(data);
    expect(html).toContain('>2 people need a team<');
    expect(html).toContain(`href="/admin/users/${id(1)}"`);
    expect(html.indexOf('see only their own work')).toBeLessThan(html.indexOf('Lead without'));
    expect(html.indexOf('No target can be set')).toBeLessThan(html.indexOf('Caller without'));
    // The other company's tab says how many need one there; the person stands on its own page.
    expect(html).not.toContain('Other<');
    expect(html).toContain('href="/admin/teams?company=2"');
    expect(html).toContain('1 person needs a team');
    expect(teamsPage(data, { company: SECOND })).toContain('Other<');
  });

  it('has a button at the head of them that leads to who needs somebody in that company', () => {
    const caller = {
      userId: id(2),
      displayName: 'Caller without',
      entityId: 2,
      roleKey: 'tele_caller_cc',
      gap: 'no_target',
    } as const;
    const html = teamsPage({ withoutTeam: [caller] }, { company: SECOND });
    const button = /href="([^"]*)"[^>]*>See them in People</.exec(html);
    expect(button?.[1]?.replace('&amp;', '&')).toBe(
      peopleHref('needs_you', { entityId: SECOND.id }),
    );
    expect(teamsPage({}, { company: SECOND })).not.toContain('See them in People');
  });

  it('shows no tabs to a person of one company', () => {
    expect(teamsPage({}, { companies: [FIRST] })).not.toContain('/admin/teams?company=');
  });

  it('offers a change of a live team only, and folds the archived ones under their name', () => {
    const html = teamsPage({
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
        { ...team, id: id(5), name: 'Elsewhere', entityId: 2, leads: [] },
      ],
    });
    expect(html).toContain('More actions for North');
    expect(html).not.toContain('More actions for Old');
    expect(html).toContain('Open the people of North');
    expect(html).toContain('3 people');
    expect(html.indexOf('Archived teams')).toBeLessThan(html.indexOf('Old'));
    expect(html).not.toContain('Elsewhere');
  });
});

describe('Admin › Teams on the first day', () => {
  const without = (n: number) => ({
    userId: id(100 + n),
    displayName: `Caller ${String(n)}`,
    entityId: 1,
    roleKey: 'tele_caller_cc' as const,
    gap: 'no_target' as const,
  });
  const live = {
    id: id(3),
    entityId: 1,
    name: 'North',
    archivedAt: null,
    leads: [],
    people: 0,
    leadsLeft: 0,
  };
  const page = (teams: TeamsScreenDto['teams'], people: number) =>
    teamsPage({ teams, withoutTeam: Array.from({ length: people }, (_, n) => without(n)) });

  it('puts Add a team first, whatever the lists hold', () => {
    for (const teams of [[], [live]]) {
      const html = page(teams, 2);
      expect(html.indexOf('Add a team<')).toBeGreaterThan(-1);
      expect(html.indexOf('Add a team<')).toBeLessThan(html.indexOf('people need a team'));
    }
  });

  it('says that a company with no team starts with one, before any name', () => {
    const html = page([], 2);
    const first = 'Add a team first, then choose it for each of them.';
    expect(html.indexOf(first)).toBeGreaterThan(-1);
    expect(html.indexOf(first)).toBeLessThan(html.indexOf('Caller 0'));
    expect(page([live], 2)).not.toContain(first);
  });

  it('shows ten names of a long list, and the rest when they are asked for', () => {
    const html = page([live], 12);
    expect(html).toContain('12 people need a team');
    expect(html).toContain('Caller 9');
    expect(html).not.toContain('Caller 10');
    expect(html).toContain('Show all 12');
    expect(page([live], 10)).not.toContain('Show all');
  });

  it('never says that a Store Manager needs a team, and says when none is right', () => {
    const html = teamsPage({
      teams: [live],
      withoutTeam: [{ ...without(1), roleKey: 'store_manager', gap: 'may_do_without' }],
    });
    expect(html).not.toContain('needs a team');
    expect(html).toContain('1 person works without a team');
    expect(html).toContain('This is as it should be when the shop is not part of a sales team.');
  });

  it('marks a team lead who never signed in, and says which leads were left behind', () => {
    const html = page(
      [{ ...live, leads: [{ displayName: 'New lead', invited: true }], leadsLeft: 2 }],
      0,
    );
    expect(html).toContain('New lead (invited)');
    expect(html).toContain('2 open leads left behind');
    // The people of a team with nobody in it are opened all the same: the leads are moved there.
    expect(html).toContain('No one');
    expect(html).toContain('Open the people of North');
    expect(html).not.toContain('see every lead');
  });

  it('says in words that leads left behind are not known, for whoever does not see every lead', () => {
    const html = page([{ ...live, leadsLeft: null }], 0);
    expect(html).toContain('this page can&#x27;t say if open leads were left behind on a team.');
    expect(html).not.toContain('left behind</');
    // The people of the team still open, where it says whom to ask.
    expect(html).toContain('Open the people of North');
    const sheet = render(<LeadsLeft left={null} onMoveLeads={vi.fn()} />);
    expect(sheet).toContain('open leads that people left behind on this team are not listed.');
    expect(sheet).toContain('Ask a General Manager');
  });
});

describe('the dialogs of a team', () => {
  it('offers Move all leads for whoever left open leads on the team, and Leads for nobody’s', () => {
    const html = render(
      <LeadsLeft
        left={[
          { userId: id(8), displayName: 'Gone person', openLeads: 2 },
          { userId: null, displayName: null, openLeads: 1 },
        ]}
        onMoveLeads={vi.fn()}
      />,
    );
    expect(html).toContain('Move all leads of Gone person');
    expect(html).toContain('2 open leads');
    expect(html).toContain('1 open lead has no owner.');
    expect(html).toContain('href="/leads"');
  });

  it('offers Move all leads in every company viewed, the person’s own first', () => {
    const user = { entityRoles: [{ entityId: 2, roleKey: 'tele_caller_cc', teamId: null }] };
    expect(moveLeadsCompanies(user as unknown as UserDto, COMPANIES).map((c) => c.id)).toEqual([
      2, 1,
    ]);
  });
});

describe('an empty screen that needs a team', () => {
  const queues = (inTeam: boolean) =>
    render(<CallersTable people={[]} companies={NAMES} showCompany={false} inTeam={inTeam} />);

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
    // There is no form above to choose in.
    expect(targets('not_in_team')).not.toContain('count above');
  });
});

describe('the team in the invitation and Change roles', () => {
  const TEAM = { id: id(5), entityId: 1, name: 'North', archivedAt: null, hasLead: true };
  const OPTIONS = TeamOptionsDto.parse({
    teams: [
      TEAM,
      { ...TEAM, id: id(6), name: 'Closed one', archivedAt: '2026-12-23T04:30:00.000Z' },
      { ...TEAM, id: id(7), entityId: 2, name: 'Pumps' },
    ],
    rolesNeedingTeam: ['sales_team_lead'],
    rolesNeedingTarget: ['tele_caller_cc'],
  });
  const field = (
    choices: RoleChoices,
    more: {
      current?: EntityRoleDto[];
      openLeads?: OpenLeadsDto[] | null;
      options?: TeamOptionsDto;
      errorRow?: number;
    } = {},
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
        {...(more.errorRow === undefined
          ? {}
          : { error: 'Not available', errorRow: more.errorRow })}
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
    const html = field(lead(''), {
      options: { ...OPTIONS, teams: [] },
    });
    expect(html).toContain('Add one on the Teams page first.');
  });

  it('says how many open leads go along, and warns when nobody will see them', () => {
    const current: EntityRoleDto[] = [{ entityId: 1, roleKey: 'sales_team_lead', teamId: TEAM.id }];
    const leaves = field(lead(''), { current, openLeads: [{ entityId: 1, openLeads: 4 }] });
    expect(leaves).toContain('Their 4 open leads leave the team with them');
    expect(leaves).toContain('No team lead will see this work.');
    expect(leaves).toContain('Without a team, this person sees only their own work.');
    expect(field(lead(''), { current })).toContain(
      'Their leads, customers and orders leave the team with them, and so do the tasks and chats about their own leads.',
    );

    const without: EntityRoleDto[] = [{ entityId: 1, roleKey: 'sales_team_lead', teamId: null }];
    const joins = field(lead(TEAM.id), {
      current: without,
      openLeads: [{ entityId: 1, openLeads: 1 }],
    });
    expect(joins).toContain('Their 1 open lead goes along');
    expect(joins).toContain('This person sees the leads, customers and calls of this team.');
  });

  it('says that customers, orders and the work about their own leads go too, also with no open lead', () => {
    const caller = (teamId: string) => ({ 1: { roleKey: 'tele_caller_cc', teamId } });
    const none = [{ entityId: 1, openLeads: 0 }];
    const at = (teamId: string | null): EntityRoleDto[] => [
      { entityId: 1, roleKey: 'tele_caller_cc', teamId },
    ];
    expect(field(caller(TEAM.id), { current: at(null), openLeads: none })).toContain(
      'Their customers, their orders, and the tasks and chats about their own leads go along. The team lead will see them.',
    );
    expect(field(caller(''), { current: at(TEAM.id), openLeads: none })).toContain(
      'Their customers, their orders, and the tasks and chats about their own leads leave the team with them. No team lead will see this work.',
    );
  });

  it('gives no number to whoever does not see every lead, and says what it cannot say', () => {
    const current: EntityRoleDto[] = [{ entityId: 1, roleKey: 'sales_team_lead', teamId: TEAM.id }];
    const leaves = field(lead(''), { current, openLeads: null });
    expect(leaves).toContain('Their leads, customers and orders leave the team with them');
    expect(leaves).not.toContain('open lead');
    // They have no role there now, and may still own leads from before.
    const back = field(lead(TEAM.id), { openLeads: null });
    expect(back).toContain('say if they still have open leads in this company.');
    expect(field(lead(TEAM.id), { openLeads: [] })).not.toContain('still have open leads');
    expect(field(lead(TEAM.id))).not.toContain('still have open leads');
  });

  it('says that nobody can say which leads stay where the access goes, to whoever does not see them', () => {
    const current: EntityRoleDto[] = [{ entityId: 1, roleKey: 'sales_team_lead', teamId: TEAM.id }];
    const gone = field({}, { current, openLeads: null });
    expect(gone).toContain(
      'say if they have open leads in this company. If they do, the leads stay',
    );
    // Not of a company they never worked in, nor to whoever is given the number.
    expect(gone.match(/the leads stay with them/g)).toHaveLength(1);
    expect(field({}, { current, openLeads: [] })).not.toContain('the leads stay with them');
  });

  it('never says a team lead sees the work where the team has none', () => {
    const caller = { 1: { roleKey: 'tele_caller_cc', teamId: TEAM.id } };
    const options = { ...OPTIONS, teams: [{ ...TEAM, hasLead: false }] };
    const html = field(caller, { options });
    expect(html).toContain('This team has no team lead yet.');
    expect(html).not.toContain('The team lead of this team sees');
    expect(field(caller)).toContain('The team lead of this team sees');
  });

  it('says that a caller without a team can be given no target', () => {
    expect(field({ 1: { roleKey: 'tele_caller_cc', teamId: '' } })).toContain(
      'No target can be set for this person until they are in a team.',
    );
  });

  it('shows a refused team under the team of its own company', () => {
    const both = {
      1: { roleKey: 'accounts', teamId: '' },
      2: { roleKey: 'accounts', teamId: id(7) },
    };
    const html = field(both, { errorRow: 1 });
    expect(html).toContain('id="t-team-2-error"');
    expect(html).not.toContain('id="t-1-error"');
  });
});
