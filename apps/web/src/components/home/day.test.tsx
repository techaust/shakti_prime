import type { HomeMarkDto } from '@shakti/contracts';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToReadableStream } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { HomeReach } from '../../screens/home-waiting';

// The day line and the title over it (docs/runs/phase7/vs-home.md, vs-home-work.md): what they say
// of a visit nobody marked done, and that a read that failed is never an empty day or a small count.

const NOW = new Date('2026-12-23T05:30:00.000Z');

const answers = vi.hoisted((): { by: Record<string, unknown> } => ({ by: {} }));
const failed = { ok: false, error: 'internal', reference: 'ref-1' };
const reads = (names: readonly string[]) =>
  Object.fromEntries(
    names.map((name) => [
      name,
      () => Promise.resolve(name in answers.by ? { ok: true, data: answers.by[name] } : failed),
    ]),
  );
vi.mock('../../actions/home-work', () =>
  reads([
    'homeGoodsIn',
    'homeScheduleToday',
    'homeOwnWork',
    'homeMoneyDay',
    'homeStaffToday',
    'homeLeaves',
    'homeStore',
    'homeFieldDay',
    'homeRunningLow',
    'homeGoodsOut',
    'homeOpenCounts',
    'homeScheduleTomorrow',
    'homeStages',
    'homeTeamToday',
    'homeWhoToAsk',
    'homeDealersOver',
    'homeAccountsMonth',
    'homeHrMonth',
  ]),
);
vi.mock('../../actions/home-day', () =>
  reads(['homeDayLanes', 'homeWaiting', 'homeTeamQueues', 'homeSteps', 'homeFirstSteps']),
);
vi.mock('../../actions/home', () => ({ homeCaller: vi.fn() }));
vi.mock('../../actions/agents', () => ({ inboxCount: vi.fn() }));
vi.mock('../../actions/support', () => ({ testNow: () => Promise.resolve(NOW) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => undefined }),
  usePathname: () => '/home',
}));
vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(
      createTranslator({ locale: 'en', messages: en, namespace: namespace as 'home' }),
    ),
}));

const { HomeDay } = await import('./day');
const { HomeTitle } = await import('./waits');

const reach: HomeReach = {
  me: 'me',
  viewed: [1],
  answers: () => true,
  opens: () => true,
  page: () => true,
  oneAtATime: false,
  may: () => true,
};

async function html(part: ReactNode): Promise<string> {
  const stream = await renderToReadableStream(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {part}
    </NextIntlClientProvider>,
  );
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll('<!-- -->', '');
}

const visit = (id: string, over: Partial<HomeMarkDto> = {}): HomeMarkDto => ({
  id,
  opens: `p-${id}`,
  startsAt: '2026-12-23T03:30:00.000Z',
  endsAt: '2026-12-23T04:30:00.000Z',
  allDay: false,
  tone: 'late',
  number: null,
  name: 'Mangal Ram',
  place: 'Sikar',
  who: null,
  step: { key: 'survey', title: null },
  accountId: null,
  ...over,
});
const lanes = (marks: HomeMarkDto[], more = 0) => ({
  lanes: [{ lane: 'visits', entityId: 1, person: null, marks, more, late: 0 }],
  next: [],
  moreCallers: 0,
});
const NOTHING = { lanes: [], next: [], moreCallers: 0 };

beforeEach(() => {
  answers.by = { homeWaiting: [], homeOwnWork: [] };
});

describe('the day line', () => {
  it('says of a visit past its hour what the schedule says, to its engineer too', async () => {
    answers.by.homeDayLanes = lanes([visit('a')]);
    const shown = await html(<HomeDay sections={['field']} reach={reach} />);
    expect(shown).toContain('Not marked done yet');
    expect(shown).not.toMatch(/\bLate\b/);
  });

  it('gives no way to a project they are not among the people of', async () => {
    answers.by.homeDayLanes = lanes([visit('a'), visit('b', { name: null, place: null })]);
    const shown = await html(<HomeDay sections={['field']} reach={reach} />);
    expect(shown).toContain('p-a');
    expect(shown).not.toContain('p-b');
  });

  it('underlines the way to the rest, which stands among other words', async () => {
    answers.by.homeDayLanes = lanes([visit('a')], 4);
    const shown = await html(<HomeDay sections={['manager']} reach={reach} />);
    const [rest] = /<a [^>]*>and 4 more<\/a>/.exec(shown) ?? [];
    expect(rest).toMatch(/class="[^"]*(?<!:)\bunderline\b(?!-)/);
  });

  it('never calls a day empty whose people could not be read', async () => {
    answers.by.homeDayLanes = NOTHING;
    const shown = await html(<HomeDay sections={['hr']} reach={reach} />);
    expect(shown).not.toContain(en.home.day.empty);
    expect(shown).toContain('We couldn’t load your day.');
    // Read, and with nobody in it, it is one.
    answers.by.homeStaffToday = [];
    expect(await html(<HomeDay sections={['hr']} reach={reach} />)).toContain(en.home.day.empty);
  });
});

describe('the title of the day', () => {
  const leaves = [{ waiting: { entityId: 1, count: 3, rows: [] }, beside: [] }];

  it('counts what HR answers only where all of it was read', async () => {
    answers.by.homeLeaves = leaves;
    expect(await HomeTitle({ section: 'hr' })).toBe('3 answers to give');
    delete answers.by.homeWaiting;
    expect(await HomeTitle({ section: 'hr' })).toBe('Today');
    answers.by.homeWaiting = [];
    delete answers.by.homeLeaves;
    expect(await HomeTitle({ section: 'hr' })).toBe('Today');
  });

  it('says "No visits" only of a schedule that was read', async () => {
    const day = { entityId: 1, day: '2026-12-23', visits: 0, clashing: 0, lanes: [], moreLanes: 0 };
    answers.by.homeScheduleToday = [day];
    expect(await HomeTitle({ section: 'project' })).toBe('No visits today');
    answers.by.homeScheduleToday = [];
    expect(await HomeTitle({ section: 'project' })).toBe('Today');
  });
});
