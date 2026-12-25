import type {
  JobCostGroupDto,
  LeaderboardRowDto,
  MyProgressDto,
  PermissionGrant,
  TeamProgressDto,
} from '@shakti/contracts';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { renderToReadableStream } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { Callers, TeamTargets } from './lead';
import { MarginsBlock } from './margins';
import { homeReach } from '../../screens/menu-access';
import { OwnTargets } from './targets';

// The server's translator reads the request's catalogue; here it is the English one.
vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(
      createTranslator({ locale: 'en', messages: en, namespace: namespace as 'home' }),
    ),
}));

const answers = vi.hoisted(() => ({ teams: [] as unknown[], progress: [] as unknown[] }));
vi.mock('../../actions/targets', () => ({
  teamProgress: ({ period }: { period: string }) =>
    Promise.resolve({
      ok: true,
      data: answers.teams.filter((t) => (t as TeamProgressDto).period === period),
    }),
  myProgress: () => Promise.resolve({ ok: true, data: answers.progress }),
}));
vi.mock('./reads', () => ({
  readNow: () => Promise.resolve(new Date('2031-05-20T06:30:00Z')),
  readTeamQueues: () => Promise.resolve({ ok: true, data: [] }),
  readWaiting: () => Promise.resolve({ ok: true, data: [] }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

/** The callers' table of a team lead whose teams answered these. */
const callers = (teams: TeamProgressDto[], period: 'day' | 'month') => {
  answers.teams = teams;
  return render(
    Callers({ entityIds: [1], period, metric: 'calls', companies: COMPANIES, reach: REACH }),
  );
};

const COMPANIES = { 1: 'Shakti Supreme' };
const LEAD: PermissionGrant[] = [{ key: 'calls.log', scope: 'team' }];
const REACH = homeReach(
  [{ entityId: 1, roleKey: 'sales_team_lead', grants: LEAD }],
  [1],
  'me',
  LEAD,
);

/** A section and the server components inside it, waited for as the page waits for them. */
async function render(section: Promise<React.ReactNode>): Promise<string> {
  const stream = await renderToReadableStream(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {await section}
    </NextIntlClientProvider>,
  );
  await stream.allReady;
  return new Response(stream).text();
}

describe('the margin on jobs', () => {
  const period = { from: '2031-04-01', to: '2031-05-20' };
  const group = (over: Partial<JobCostGroupDto> = {}): JobCostGroupDto => ({
    key: 'farmer_pumps',
    name: null,
    jobs: 5,
    costs: { material: '0.00', labour: '700.00', expense: '0.00', warranty: '0.00', other: '0.00' },
    totalCost: '9200.00',
    budget: '0.00',
    budgetedMaterial: '0.00',
    variance: '0.00',
    revenue: '10500.00',
    margin: '2100.00',
    marginShareBp: 2000,
    noRevenueJobs: 3,
    creditedJobs: 1,
    budgetIncompleteJobs: 0,
    ...over,
  });

  it('says whose costs stand beside the margin of the billed jobs, and which were credited', async () => {
    const summary = {
      entityId: 1,
      entityIds: [1],
      ...period,
      by: 'segment' as const,
      groups: [group()],
      total: group({ key: 'total' }),
    };
    const html = await render(
      MarginsBlock({
        margins: { ...period, group: null, companies: [summary] },
        companies: COMPANIES,
        reach: REACH,
      }),
    );
    // The cost is of every job, the margin of the billed ones: the column says so.
    expect(html).toContain('Cost of all jobs');
    expect(html).not.toContain('Cost of jobs');
    expect(html).toContain('2 jobs with no revenue yet; 1 job credited in full');
  });
});

describe('Home of somebody in no team', () => {
  it('gives a team lead one reason for their team and its queues, never that nobody calls', async () => {
    const html = await callers([], 'day');
    expect(html).toContain(en.common.notInTeam);
    expect(html).not.toContain(en.calling.team.empty);
  });

  it('tells a caller why no target is set, by whether they are in a team', async () => {
    const progress: MyProgressDto[] = [{ entityId: 1, periods: [] }];
    answers.progress = progress;
    const home = (inTeam: boolean) =>
      render(OwnTargets({ period: 'day', entityIds: [1], companies: COMPANIES, inTeam }));
    expect(await home(false)).toContain(en.home.targets.noTeam);
    expect(await home(false)).not.toContain(en.home.targets.none);
    expect(await home(true)).toContain(en.home.targets.none);
  });
});

describe('the leaderboard says who came or left in the period', () => {
  const NOON = (day: string) => `2031-05-${day}T06:30:00.000Z`;
  const row = (callerName: string, over: Partial<LeaderboardRowDto> = {}): LeaderboardRowDto => ({
    callerId: callerName,
    callerName,
    inTeam: true,
    joinedAt: null,
    leftAt: null,
    whyNoTarget: null,
    metrics: (['calls', 'qualified', 'orders', 'kw'] as const).map((metric) => ({
      metric,
      target: null,
      actual: 1,
      fraction: null,
    })),
    ...over,
  });
  const home = (leaderboard: LeaderboardRowDto[]) => {
    const team: TeamProgressDto = {
      entityId: 1,
      teamId: 'team',
      teamName: 'North team',
      period: 'month',
      startsOn: '2031-05-01',
      endsOn: '2031-05-31',
      metric: 'calls',
      team: [],
      leaderboard,
    };
    return callers([team], 'month');
  };
  /** How often a sentence stands on the page: once on the cards and once in the table. */
  const times = (html: string, words: string) => html.split(words).length - 1;

  it('under each name, on the cards and in the table, with one note for the team', async () => {
    const html = await home([
      row('Joined', { joinedAt: NOON('14') }),
      row('Left', { inTeam: false, leftAt: NOON('15') }),
      row('Passing', { inTeam: false, joinedAt: NOON('12'), leftAt: NOON('16') }),
      row('One day', { inTeam: false, joinedAt: NOON('17'), leftAt: '2031-05-17T10:30:00.000Z' }),
      row('Back', { joinedAt: NOON('19'), leftAt: NOON('18') }),
    ]);
    for (const words of [
      'Joined on 14-05-2031',
      'Left on 15-05-2031',
      'In the team from 12-05-2031 to 16-05-2031',
      'In the team on 17-05-2031',
      'Came back on 19-05-2031',
    ]) {
      expect({ words, times: times(html, words) }).toEqual({ words, times: 2 });
    }
    expect(times(html, 'for the time they were in this team.')).toBe(1);
  });

  it('nothing of who was there throughout, nor of somebody here whose role logs no calls', async () => {
    const html = await home([row('Here'), row('Storekeeper', { inTeam: false })]);
    expect(html).toContain('Storekeeper');
    expect(html).not.toMatch(/Joined on|Left on|In the team|Came back/);
    expect(html).not.toContain('for the time they were in this team.');
  });

  it('a word why somebody has no target there, beside the name, on the cards and in the table', async () => {
    const html = await home([
      row('Unset', { whyNoTarget: 'not_set' }),
      row('Suspended', { inTeam: false, whyNoTarget: 'cannot_sign_in' }),
      row('Storekeeper', { inTeam: false, whyNoTarget: 'logs_no_calls' }),
    ]);
    for (const words of [
      'No target set',
      'Can&#x27;t sign in now, so no target is shown',
      'Doesn&#x27;t log calls now, so no target is shown',
    ]) {
      expect({ words, times: times(html, words) }).toEqual({ words, times: 2 });
    }
  });

  it('no such word of who left, nor of who has a target; and a caption true of everybody', async () => {
    const aimed = row('Aimed');
    aimed.metrics = aimed.metrics.map((m) => ({ ...m, target: 40, fraction: 0.025 }));
    const html = await home([aimed, row('Left', { inTeam: false, leftAt: NOON('15') })]);
    expect(html).toContain('1 of 40');
    expect(html).not.toMatch(/No target set|no target is shown/);
    // Who left is no caller of the team, and only who is one now has a target beside the figures.
    expect(times(html, 'Work done in your team, This month')).toBeGreaterThan(0);
    expect(html).not.toContain('Callers of your team');
  });
});

describe('the targets of a team', () => {
  const team = (period: TeamProgressDto['period'], target: number | null): TeamProgressDto => ({
    entityId: 1,
    teamId: 'team',
    teamName: 'North team',
    period,
    startsOn: '2031-05-01',
    endsOn: '2031-05-31',
    metric: 'calls',
    team: [{ metric: 'calls', target, actual: 3, fraction: null }],
    leaderboard: [],
  });
  const targets = (teams: TeamProgressDto[]) => {
    answers.teams = teams;
    return render(
      TeamTargets({ entityIds: [1], period: 'day', metric: 'calls', companies: COMPANIES }),
    );
  };
  const heading = { day: 'Team target today', month: 'Team target this month' };

  it('show a target of the month where it is the only one, and never say there is none', async () => {
    const html = await targets([team('day', null), team('week', null), team('month', 90)]);
    expect(html).toContain(heading.month);
    expect(html).not.toContain(heading.day);
    expect(html).not.toContain(en.home.targets.teamNone);
  });

  it('show every period with a target, the day first', async () => {
    const html = await targets([team('day', 40), team('week', null), team('month', 90)]);
    expect(html.indexOf(heading.day)).toBeGreaterThan(-1);
    expect(html.indexOf(heading.month)).toBeGreaterThan(html.indexOf(heading.day));
  });

  it('say that none is set only where no period has one', async () => {
    const html = await targets([team('day', null), team('week', null), team('month', null)]);
    expect(html).toContain(en.home.targets.teamNone);
  });
});
