import type {
  LeaveRequestRowDto,
  LeftSignInDto,
  NightClosedDto,
  PersonStandingDto,
  UserDto,
  VisitsAsRead,
  VisitsInTheWayDto,
} from '@shakti/contracts';
import type { Route } from 'next';
import { addDays } from './schedule';
import { personHref } from './user-roles';

// What the screens say when a person leaves (docs/03-roadmap-appendix/phase5.md §6.4).

/** The id of the name above a person's page, which takes the focus when the pressed button goes. */
export const PERSON_HEADING = 'person-name';

export type StandingKind = keyof PersonStandingDto;

export interface StandingLine {
  kind: StandingKind;
  count: number;
  /** The teams by name, or the companies it is in. */
  where: string;
}

const KINDS: readonly StandingKind[] = [
  'openLeads',
  'projects',
  'visits',
  'chats',
  'leaveToDecide',
  'correctionsToDecide',
  'claimsToDecide',
  'teams',
];

const inWords = (names: readonly string[]) =>
  new Intl.ListFormat('en-IN', { type: 'conjunction' }).format(names);

/** The lines of what stands in a person's name, and whether the reader may not see all of it. */
export function standingLines(
  standing: PersonStandingDto,
  companies: Readonly<Record<number, string>>,
): { lines: StandingLine[]; unread: boolean } {
  const lines = KINDS.flatMap((kind): StandingLine[] => {
    if (kind === 'teams') {
      const teams = standing.teams ?? [];
      return teams.length === 0
        ? []
        : [{ kind, count: teams.length, where: inWords(teams.map((t) => t.name)) }];
    }
    const rows = standing[kind] ?? [];
    return rows.length === 0
      ? []
      : [
          {
            kind,
            count: rows.reduce((sum, r) => sum + r.count, 0),
            where: inWords(rows.map((r) => companies[r.entityId] ?? '').filter(Boolean)),
          },
        ];
  });
  return { lines, unread: KINDS.some((kind) => standing[kind] === null) };
}

/** How many visits a question about a person names or counts. */
export const visitsShown = ({ visits, others }: VisitsInTheWayDto): number =>
  visits.length + others;

/** What such a question showed, to go with its answer; not read, it showed none. */
export const visitsSeen = (shown: VisitsInTheWayDto | undefined): VisitsAsRead => ({
  visits: shown?.visits.map(({ id, startsAt }) => ({ id, startsAt })) ?? [],
  others: shown?.others ?? 0,
});

/** Where each is handed over, for the reader's own menu. */
export type StandingLinks = Partial<Record<StandingKind, Route>>;

const SCREEN_OF: Record<Exclude<StandingKind, 'openLeads'>, string> = {
  projects: 'projects',
  visits: 'projects-schedule',
  chats: 'messages',
  leaveToDecide: 'hr-leave',
  correctionsToDecide: 'hr-attendance-team',
  claimsToDecide: 'finance-expenses',
  teams: 'admin-teams',
};

/**
 * The links of what stands in a person's name: each screen only where the reader's menu holds it,
 * and the open leads to the person's page in People, where *Move all leads* is.
 */
export function standingLinks(
  menu: readonly { id: string; href: Route }[],
  userId: string,
): StandingLinks {
  const at = (id: string) => menu.find((item) => item.id === id)?.href;
  const links: StandingLinks = {};
  if (at('admin-users') !== undefined) links.openLeads = personHref(userId);
  for (const [kind, id] of Object.entries(SCREEN_OF) as [keyof typeof SCREEN_OF, string][]) {
    const href = at(id);
    if (href !== undefined) links[kind] = href;
  }
  return links;
}

/**
 * Whether their page in People lists what still stands in a person's name, to be handed over: of
 * whoever has left or is suspended. What stands in the name of somebody at work is theirs to do, and so it
 * is again once a staff list has them back. `leftSignIn` is how somebody who left and can still sign
 * in is named (`PersonDto`), null for anybody else.
 */
export function handsOver(
  user: Pick<UserDto, 'status' | 'left'>,
  leftSignIn: object | null,
): boolean {
  return user.left || user.status === 'suspended' || leftSignIn !== null;
}

/** What an Executive does about somebody who left and can still sign in. */
export type LeftStep = 'suspend' | 'roles' | 'every_company';

/**
 * Whoever still works in another company keeps their sign-in and loses the role where they left;
 * anybody else is suspended. Both reach every company they work in, so all of them must be viewed.
 */
export function leftStep(person: LeftSignInDto): LeftStep {
  if (!person.canChangeAccess) return 'every_company';
  return person.onStaffElsewhere ? 'roles' : 'suspend';
}

/** The first last day the reader may know, and the companies by name where a role remains. */
export function leftFacts(
  person: LeftSignInDto,
  companies: Readonly<Record<number, string>>,
): { leftOn: string | null; where: string } {
  return {
    leftOn: person.companies.find((c) => c.leftOn !== null)?.leftOn ?? null,
    where: inWords(person.companies.map((c) => companies[c.entityId] ?? '').filter(Boolean)),
  };
}

/**
 * Whose sign-in the night closed, a line for each staff record; a person with a role in a company
 * that holds none of theirs is a line only where no record of theirs is read.
 */
export function nightClosedLines(rows: readonly NightClosedDto[]): NightClosedDto[] {
  const recorded = new Set(rows.filter((r) => r.employeeId !== null).map((r) => r.userId));
  const said = new Set<string>();
  return rows.filter((r) => {
    if (r.employeeId !== null) return true;
    if (recorded.has(r.userId) || said.has(r.userId)) return false;
    said.add(r.userId);
    return true;
  });
}

/**
 * The approved leave after a person's last day that was cancelled, whole or its later days, which
 * putting them back on the staff list does not bring back.
 */
export function leaveNotBack(
  requests: readonly Pick<
    LeaveRequestRowDto,
    'withdrawnAt' | 'approvedToDate' | 'fromDate' | 'toDate' | 'state'
  >[],
  leftOn: string,
): { from: string; to: string }[] {
  return requests.flatMap((r) => {
    if (r.withdrawnAt === null) return [];
    const until = r.approvedToDate ?? r.toDate;
    if (until <= leftOn) return [];
    // Cut short, the leave ends on `toDate` now and the days after it went.
    const cut = r.state === 'approved' ? addDays(r.toDate, 1) : r.fromDate;
    return [{ from: cut, to: until }];
  });
}
