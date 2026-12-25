import {
  PersonDto,
  PersonRowDto,
  TeamOptionsDto,
  UserPageDto,
  type LeftSignInDto,
  type NightClosedDto,
  type PersonNeed,
  type PersonStandingDto,
  type SessionDto,
} from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps } from 'react';
import { renderToReadableStream, renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { PeopleScreen } from './people-screen';
import { PeopleTable } from './people-table';
import { PersonScreen } from './person-screen';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => '/admin/users',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('../../actions/admin', () => ({ listUsers: vi.fn() }));
vi.mock('../../actions/field', () => ({}));
vi.mock('../../actions/handover', () => ({ saveCallerProfile: vi.fn() }));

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

const LEFT: LeftSignInDto = {
  userId: id(1),
  name: 'Asha Devi',
  companies: [{ entityId: 1, roleKey: 'tele_caller_cc', employeeId: id(8), leftOn: '2026-12-01' }],
  onStaffElsewhere: false,
  takenOff: false,
  canChangeAccess: true,
};
/** The words alone: a date is held together in a mark of its own. */
const words = (html: string) => html.replace(/<[^>]+>/g, '');

/** A button of these words, whatever of the kit stands around them. */
const pressable = (label: string, flags = '') =>
  new RegExp(`<button[^>]*>(?:<[^>]+>)*${label}<`, flags);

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

  it('says Left only while no staff list has them', () => {
    expect(words(list({ status: 'offboarded', left: true }))).toContain('Left');
    const back = words(list({ status: 'offboarded', left: false }));
    expect(back).toContain('Suspended');
    expect(back).not.toContain('Left');
    const owner = { needs: [{ kind: 'leaves_open_leads' as const, leads: 2 }], left: false };
    expect(words(list({ status: 'offboarded', ...owner }))).toContain('Suspended');
  });

  it('offers no change of roles for a person who also works where nobody is looking', () => {
    const html = list({ needs: [gap], canChangeAccess: false });
    expect(html).toContain('Needs a team');
    expect(html).not.toContain('?change=roles');
  });
});

describe('the page of People', () => {
  const closed: NightClosedDto = {
    entityId: 2,
    userId: id(2),
    name: 'Mohan Lal',
    employeeId: id(8),
    backOnStaff: false,
    stillClosed: true,
    canChangeAccess: true,
  };
  const screen = async (
    view: 'needs_you' | 'working',
    named: { left?: LeftSignInDto[]; closed?: NightClosedDto[] },
    needsYou = 2,
  ) => {
    const people = named.left ?? [];
    const nightClosed = named.closed ?? [];
    // The two lists are fetched only when somebody is named, so the page is drawn to its end.
    const stream = await renderToReadableStream(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        <PeopleScreen
          view={view}
          chosen
          filters={{}}
          counts={{
            needsYou,
            leftSignIns: { people, more: false },
            nightClosed,
            working: 4,
            invited: 0,
            suspended: 0,
            left: 3,
            all: 7,
          }}
          initial={{ items: [], nextCursor: null }}
          selfId={id(7)}
          companies={COMPANIES}
          companyNames={NAMES}
          roles={[]}
          teamNames={{}}
          canOpenRoles
          canPutBack
        />
      </NextIntlClientProvider>,
    );
    await stream.allReady;
    return new Response(stream).text();
  };

  it('names who left and can still sign in, and whose sign-in the night closed, before the list', async () => {
    const html = await screen('needs_you', { left: [LEFT], closed: [closed] });
    expect(words(html)).toContain('Asha Devi left on 01-12-2026');
    expect(html).toContain('aria-label="Suspend Asha Devi"');
    expect(html).toContain('Marked as left in Shakti Motor Pumps. Their sign-in is closed.');
    expect(html).toContain(`href="/hr/people/${id(8)}"`);
    expect(html).toContain('2 people need you');
    // With somebody named, the empty list under them does not say that nobody is.
    expect(html).not.toContain(en.users.none.needs_you);
    expect(html).toContain('view=left');
  });

  it('names nobody on another view, and says so when nobody needs anything', async () => {
    const other = await screen('working', { left: [LEFT], closed: [closed] });
    expect(words(other)).not.toContain('left on');
    expect(await screen('needs_you', {}, 0)).toContain(en.users.none.needs_you);
  });
});

describe('a person’s own page', () => {
  const page = (
    person: Partial<PersonDto> = {},
    selfId = id(7),
    canOpenRoles = true,
    sessions: SessionDto[] = [],
    standing?: PersonStandingDto,
    takes: ComponentProps<typeof PersonScreen>['takes'] = [],
  ) =>
    render(
      <PersonScreen
        person={PersonDto.parse({
          user,
          needs: [],
          leftSignIn: null,
          openLeads: [],
          ...person,
        })}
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
        standing={standing === undefined ? undefined : { data: standing, failure: undefined }}
        links={{ openLeads: '/admin/users/own', teams: '/admin/teams' }}
        now="2026-12-24T05:30:00.000Z"
        canOpenRoles={canOpenRoles}
        takes={takes}
      />,
    );

  it('says of somebody who is given leads whether both switches are on, in one place', () => {
    const profile = {
      userId: id(1),
      name: 'Asha Devi',
      teamId: id(9),
      roleKey: 'tele_caller_lc' as const,
      isConverter: true,
      presence: 'away' as const,
      maxOpen: null,
      languages: [],
      segments: [],
    };
    const html = page({}, id(7), true, [], undefined, [
      { entityId: 1, profile },
      { entityId: 2, profile: { ...profile, roleKey: 'tele_caller_cc', isConverter: false } },
    ]);
    // The converter's first switch is on, their own is off, and who turns it on is said.
    expect(html).toMatch(/role="switch"[^>]* checked=""/);
    expect(html.match(/role="switch"/g)).toHaveLength(1);
    expect(words(html)).toContain('Takes qualified leads, Shakti Supreme');
    expect(words(html)).toContain('“Taking new leads” is off, so no new lead comes to them.');
    expect(words(html)).toContain('Asha Devi turns it on in the menu under their own name.');
    expect(words(page())).not.toContain('Taking leads');
  });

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

  it('says of somebody who left that they can still sign in, and what stands in their name', () => {
    const standing: PersonStandingDto = {
      openLeads: [{ entityId: 1, count: 4 }],
      visits: [],
      leaveToDecide: [],
      correctionsToDecide: [],
      claimsToDecide: [],
      teams: [{ teamId: id(9), entityId: 1, name: 'North' }],
    };
    const open = page({ leftSignIn: LEFT }, id(7), true, [], standing);
    expect(words(open)).toContain('Asha Devi left on 01-12-2026');
    expect(open).toMatch(pressable('Suspend'));
    expect(open).toContain('Still in the name of Asha Devi');
    expect(open).toContain('4 open leads');
    // The leads are moved here: no link leads from the page to itself.
    expect(open).toMatch(pressable('Move all leads'));
    expect(open).not.toContain('/admin/users/own');
    expect(open).toContain('href="/admin/teams"');

    // Closed, the leads have their band, and are not said twice.
    const shut = page(
      {
        user: { ...user, status: 'offboarded', left: true },
        needs: [{ kind: 'leaves_open_leads', leads: 4 }],
        openLeads: [{ entityId: 1, leads: 4 }],
      },
      id(7),
      true,
      [],
      standing,
    );
    expect(words(shut)).toContain('Left');
    expect(shut).toContain('4 open leads are still with Asha Devi');
    expect(shut.match(pressable('Move all leads', 'g'))).toHaveLength(1);
    expect(shut).toContain('1 team with no other team lead');
    // They come back in the roles they are to have.
    expect(shut).toContain('?change=roles');
  });

  it('leads to their roles where another company has them at work, and to nothing from one company', () => {
    const elsewhere = page({ leftSignIn: { ...LEFT, onStaffElsewhere: true } });
    expect(elsewhere).toContain('Take away their role in Shakti Supreme.');
    expect(elsewhere).not.toMatch(pressable('Suspend'));
    expect(elsewhere.match(/\?change=roles/g)).toHaveLength(2);
    const alone = page({
      user: { ...user, canChangeAccess: false },
      leftSignIn: { ...LEFT, canChangeAccess: false },
    });
    expect(words(alone)).toContain('Asha Devi left on 01-12-2026');
    expect(alone).not.toMatch(pressable('Suspend'));
    expect(alone.match(/choose All companies/gi)).toHaveLength(1);
  });

  it('offers nothing to an Executive who left on their own page, and says whom to ask', () => {
    const own = page({ leftSignIn: LEFT }, user.id);
    expect(words(own)).toContain('Asha Devi left on 01-12-2026');
    expect(words(own)).toContain('Ask another Executive.');
    expect(own).not.toMatch(pressable('Suspend'));
    expect(own).not.toContain('Suspend them');
  });

  it('sends the invitation again to somebody still invited, from their page', () => {
    const invited = {
      user: { ...user, status: 'invited' as const, lastLoginAt: null },
      needs: [{ kind: 'never_signed_in' as const, since: '2026-12-21T03:42:00.000Z' }],
    };
    expect(page(invited)).toMatch(pressable('Send invitation again'));
    const alone = page({ ...invited, user: { ...invited.user, canChangeAccess: false } });
    expect(alone).toContain('Asha Devi has not signed in yet');
    expect(alone).not.toContain('Send invitation again');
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
