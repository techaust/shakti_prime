import {
  PersonDto,
  PersonRowDto,
  TeamOptionsDto,
  UserPageDto,
  type PersonNeed,
  type SessionDto,
} from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { PeopleTable } from './people-table';
import { PersonScreen } from './person-screen';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => '/admin/users',
}));
vi.mock('../../actions/admin', () => ({ listUsers: vi.fn() }));
vi.mock('../../actions/field', () => ({}));

const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const NAMES = { 1: 'Shakti Supreme', 2: 'Shakti Motor Pumps' };
const COMPANIES = [
  { id: 1, name: NAMES[1] },
  { id: 2, name: NAMES[2] },
];
const user = {
  id: id(1),
  email: 'asha@shakti.test',
  displayName: 'Asha Devi',
  phone: null,
  status: 'active' as const,
  left: false,
  theme: 'system' as const,
  twoFactorEnabled: false,
  lastLoginAt: '2026-12-21T03:42:00.000Z',
  entityRoles: [
    { entityId: 1, roleKey: 'tele_caller_cc' as const, teamId: id(9) },
    { entityId: 2, roleKey: 'tele_caller_cc' as const, teamId: null },
  ],
  canChangeAccess: true,
  updatedAt: '2026-12-21T03:42:00.000Z',
};
const refused: PersonNeed = { kind: 'sign_in_refused', at: '2026-12-24T05:12:00.000Z' };
const gap: PersonNeed = { kind: 'needs_team', entityId: 2, gap: 'no_target' };

const render = (node: React.ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {node}
    </NextIntlClientProvider>,
  );

describe('the list of People', () => {
  const list = (person: Partial<PersonRowDto>, view: 'all' | 'needs_you' = 'all') =>
    render(
      <PeopleTable
        view={view}
        filters={{}}
        initial={UserPageDto.parse({
          items: [PersonRowDto.parse({ ...user, needs: [], ...person })],
          nextCursor: null,
        })}
        selfId={id(7)}
        companyNames={NAMES}
        teamNames={{ [id(9)]: 'North' }}
      />,
    );

  it('names a person first, with the role, every company and the team beneath', () => {
    const html = list({});
    expect(html).toContain(`href="/admin/users/${id(1)}"`);
    expect(html).toContain(
      'Tele-Caller (Cold Calling), Shakti Supreme (North), Shakti Motor Pumps',
    );
    expect(html).toContain('>Working<');
  });

  it('says each thing a person needs, and never that they are locked', () => {
    const html = list({ needs: [refused, gap] }, 'needs_you');
    expect(html).toContain('Could not sign in');
    // The kit holds the day together, the hour beside it.
    expect(html).toContain('24-12-2026</span> 10:42');
    expect(html).toContain('At Shakti Motor Pumps no target can be set for them');
    expect(html).toContain('?change=roles"');
    expect(html.toLowerCase()).not.toContain('locked');
    const left = list({ status: 'suspended', needs: [{ kind: 'leaves_open_leads', leads: 14 }] });
    expect(left).toContain('14 open leads are still theirs');
    const invited = list({
      status: 'invited',
      lastLoginAt: null,
      needs: [{ kind: 'never_signed_in', since: '2026-12-21T03:42:00.000Z' }],
    });
    expect(invited).toContain('Invited 21-12-2026');
    expect(invited).toContain('Not yet');
  });

  it('offers no change of roles for a person who also works where nobody is looking', () => {
    const html = list({ needs: [gap], canChangeAccess: false });
    expect(html).toContain('Needs a team');
    expect(html).not.toContain('?change=roles');
  });
});

describe('a person’s own page', () => {
  const page = (
    person: Partial<PersonDto> = {},
    selfId = id(7),
    canOpenRoles = true,
    sessions: SessionDto[] = [],
  ) =>
    render(
      <PersonScreen
        person={PersonDto.parse({ user, needs: [], openLeads: [], ...person })}
        selfId={selfId}
        companies={COMPANIES}
        teamOptions={TeamOptionsDto.parse({
          teams: [{ id: id(9), entityId: 1, name: 'North', archivedAt: null, hasLead: true }],
          rolesNeedingTeam: [],
          rolesNeedingTarget: ['tele_caller_cc'],
        })}
        sessions={{ data: sessions, failure: undefined }}
        currentSessionId={id(50)}
        phones={undefined}
        now="2026-12-24T05:30:00.000Z"
        canOpenRoles={canOpenRoles}
      />,
    );

  it('says the role with the open leads, and each company with its team', () => {
    const html = page({
      openLeads: [
        { entityId: 1, leads: 30 },
        { entityId: 2, leads: 7 },
      ],
    });
    expect(html).toContain('Tele-Caller (Cold Calling), with 37 open leads');
    expect(html).toContain('In the team North');
    expect(html).toContain('No team, so no target can be set for them');
    expect(html).toContain('href="/admin/roles/tele_caller_cc"');
    expect(page({ openLeads: null })).not.toContain('open lead');
    expect(page({}, id(7), false)).not.toContain('/admin/roles/');
  });

  it('shows the band and its button only when a sign-in was refused', () => {
    expect(page()).not.toContain('Let them try again');
    const html = page({ needs: [refused] });
    expect(html).toContain('Sign-in was refused after too many wrong passwords');
    expect(html).toContain('Let them try again');
  });

  it('keeps the band and says why nothing can be done, from one company of theirs', () => {
    const html = page({ user: { ...user, canChangeAccess: false }, needs: [refused, gap] });
    expect(html).toContain('Sign-in was refused after too many wrong passwords');
    expect(html).not.toContain('Let them try again');
    expect(html).not.toContain('?change=roles');
    expect(html).toContain('Asha Devi also works in a company you are not viewing');
    expect(html).toContain('choose All companies at the top of the screen first');
    // Move all leads follows one company, so it stays.
    expect(html).toContain('More actions for Asha Devi');
  });

  it('names the companies a leaver’s open leads are in, with how many', () => {
    const html = page({
      user: { ...user, status: 'suspended' },
      needs: [{ kind: 'leaves_open_leads', leads: 37 }],
      openLeads: [
        { entityId: 1, leads: 30 },
        { entityId: 2, leads: 7 },
      ],
    });
    expect(html).toContain(
      'They are at Shakti Supreme (30) and Shakti Motor Pumps (7). Move them one company at a time.',
    );
    // Of somebody still at work, only the leads where they have no role.
    const [first] = user.entityRoles;
    const moved = page({
      user: { ...user, entityRoles: first === undefined ? [] : [first] },
      needs: [{ kind: 'leaves_open_leads', leads: 7 }],
      openLeads: [
        { entityId: 1, leads: 30 },
        { entityId: 2, leads: 7 },
      ],
    });
    expect(moved).toContain('They are at Shakti Motor Pumps (7).');
    expect(moved).not.toContain('Shakti Supreme (30)');
  });

  it('marks the browser the page is read with, and leaves its Sign out to the menu', () => {
    const session = (n: number): SessionDto => ({
      id: id(n),
      userId: user.id,
      ipAddress: null,
      userAgent: null,
      createdAt: '2026-12-24T04:30:00.000Z',
      lastSeenAt: null,
      expiresAt: '2026-12-24T12:30:00.000Z',
      revokedAt: null,
      revokedReason: null,
    });
    const both = page({}, user.id, true, [session(50), session(51)]);
    // Once in the table and once in the cards of a phone.
    expect(both.match(/This browser/g)).toHaveLength(2);
    const alone = page({}, user.id, true, [session(50)]);
    expect(alone).toContain('This browser');
    expect(alone).not.toContain('Sign out');
    expect(page({}, user.id, true, [session(51)])).not.toContain('This browser');
  });

  it('offers nobody a change of their own access', () => {
    const html = page({}, user.id);
    expect(html).toContain('Asha Devi (you)');
    expect(html).not.toContain('Change roles');
    expect(html).not.toContain('More actions for');
    expect(html).not.toContain('also works in a company');
  });
});
