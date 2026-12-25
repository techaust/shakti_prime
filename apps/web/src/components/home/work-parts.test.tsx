import { HomeWaitingRowDto } from '@shakti/contracts';
import { waitingLines, type HomeReach, type WaitingPart } from '../../screens/home-waiting';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToReadableStream } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { laneHref } from '../../screens/project-list';

// The parts of the homes of the work (docs/runs/phase7/vs-home-work.md), each with an answer, with
// nothing to show, and with a read that failed: what is empty is left out or said in a sentence,
// and what could not be read says so with a way to try again.

const NOW = new Date('2026-12-23T05:30:00.000Z');

const answers = vi.hoisted((): { by: Record<string, unknown> } => ({ by: {} }));
vi.mock('../../actions/home-work', () => {
  const names = [
    'homeGoodsOut',
    'homeGoodsIn',
    'homeRunningLow',
    'homeOpenCounts',
    'homeStore',
    'homeScheduleToday',
    'homeScheduleTomorrow',
    'homeStages',
    'homeTeamToday',
    'homeFieldDay',
    'homeOwnWork',
    'homeMoneyDay',
    'homeWhoToAsk',
    'homeDealersOver',
    'homeAccountsMonth',
    'homeHrMonth',
    'homeLeaves',
    'homeStaffToday',
  ];
  return Object.fromEntries(
    names.map((name) => [
      name,
      () =>
        Promise.resolve(
          name in answers.by
            ? { ok: true, data: answers.by[name] }
            : { ok: false, error: 'internal', reference: 'ref-1' },
        ),
    ]),
  );
});
// The reads of the other homes, which these parts never call.
vi.mock('../../actions/home-day', () => ({
  homeDayLanes: vi.fn(),
  homeFirstSteps: vi.fn(),
  homeSteps: vi.fn(),
  homeTeamQueues: vi.fn(),
  homeWaiting: vi.fn(),
}));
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

const { DealersOver, WhoToAsk } = await import('./accounts');
const { JobNeeds, jobTitle, NextVisits, OpenJobButton, OwnWork } = await import('./field-engineer');
const { LeavesAsked, NotInYet } = await import('./hr');
const { NotMoving, ToPick } = await import('./inventory-manager');
const { MonthEnd } = await import('./month-end');
const { Clashes, Stages, TeamToday, Tomorrow } = await import('./project-manager');
const { GoodsIn, GoodsOut, RunningLow, StockCounts } = await import('./store-manager');
const { WaitingLineItem, WaitingRecord } = await import('./waiting');

const reach: HomeReach = {
  me: 'me',
  viewed: [1],
  answers: () => true,
  opens: () => true,
  page: () => true,
  oneAtATime: false,
  may: () => true,
};
const companies = { 1: 'Shakti Supreme', 2: 'Shakti Motor Pumps' };

async function html(part: ReactNode): Promise<string> {
  const stream = await renderToReadableStream(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {part}
    </NextIntlClientProvider>,
  );
  await stream.allReady;
  // A day is held together in a span of its own (`keepDates()`): here its words are what counts.
  return (await new Response(stream).text())
    .replaceAll('<!-- -->', '')
    .replace(/<span class="whitespace-nowrap">([\d-]+)<\/span>/g, '$1');
}

const PARTS: [string, string[], () => ReactNode][] = [
  ['the goods going out', ['homeGoodsOut'], () => <GoodsOut reach={reach} />],
  ['the goods coming in', ['homeGoodsIn'], () => <GoodsIn reach={reach} />],
  ['what runs low', ['homeRunningLow'], () => <RunningLow reach={reach} />],
  ['the stock counts', ['homeOpenCounts'], () => <StockCounts reach={reach} />],
  ['the goods to pick', ['homeStore'], () => <ToPick reach={reach} />],
  ['what does not move', ['homeStore'], () => <NotMoving reach={reach} companies={companies} />],
  ['tomorrow’s visits', ['homeScheduleTomorrow'], () => <Tomorrow reach={reach} />],
  ['the subsidy stages', ['homeStages'], () => <Stages reach={reach} />],
  ['this job', ['homeFieldDay'], () => <JobNeeds />],
  ['your next visits', ['homeFieldDay'], () => <NextVisits reach={reach} />],
  ['your days and claims', ['homeOwnWork'], () => <OwnWork reach={reach} />],
  ['who to ask first', ['homeWhoToAsk'], () => <WhoToAsk reach={reach} />],
  ['the dealers over their limit', ['homeDealersOver'], () => <DealersOver reach={reach} />],
  ['who is not in yet', ['homeStaffToday'], () => <NotInYet reach={reach} companies={companies} />],
  [
    'the month end',
    ['homeHrMonth'],
    () => <MonthEnd section="hr" reach={reach} companies={companies} />,
  ],
];

beforeEach(() => {
  answers.by = {};
});

describe('a part that could not be read', () => {
  it.each(PARTS)('%s says so and offers to try again', async (name, _reads, part) => {
    const shown = await html(part());
    expect(shown).toContain(name);
    expect(shown).toContain(en.home.part.again);
  });

  it('nothing is drawn for a role held in no company', async () => {
    for (const [, reads, part] of PARTS.filter(([name]) => name !== 'this job')) {
      answers.by = Object.fromEntries(reads.map((r) => [r, []]));
      expect(await html(part())).toBe('');
    }
  });
});

/** The words a record of a kind does not have. */
const NO_WORDS = HomeWaitingRowDto.parse({
  id: '018f0000-0000-7000-8000-000000000001',
  at: NOW.toISOString(),
});
/** The goods to be collected in one company, so many of them held. */
const collected = (rows: WaitingPart['rows'], held: number): WaitingPart => ({
  kind: 'dispatches_to_collect',
  entityId: 1,
  count: rows.length,
  at: rows[0]?.at ?? null,
  time: 'since',
  limitSet: null,
  late: null,
  held,
  shared: 0,
  rows: rows.map((r) => HomeWaitingRowDto.strip().parse({ ...r, id: NO_WORDS.id })),
  next: null,
});

const dispatch = {
  id: 'dispatch-1',
  entityId: 1,
  dispatchNo: 7,
  soNo: 'SO/7',
  customerName: 'Balaji Traders',
  place: 'Sanganer',
  toHubName: null,
  createdAt: '2026-12-22T10:00:00.000Z',
  lines: 6,
  linesPicked: 1,
  holds: [] as string[],
};

describe('the store', () => {
  it('says of each packed dispatch that it is ready or what it waits for', async () => {
    answers.by.homeGoodsOut = [
      {
        entityId: 1,
        rows: [
          dispatch,
          {
            ...dispatch,
            id: 'dispatch-2',
            holds: ['eway_bill_required', 'payment_milestone_open'],
          },
          { ...dispatch, id: 'dispatch-3', customerName: null, soNo: null, toHubName: 'Sikar hub' },
        ],
        count: 8,
      },
    ];
    const shown = await html(<GoodsOut reach={reach} />);
    expect(shown).toContain('Balaji Traders, Sanganer');
    expect(shown).toContain('SO/7, 6 items');
    expect(shown).toContain('Ready to leave');
    expect(shown).toContain('Held: E-way bill and 1 more');
    expect(shown).toContain('Sikar hub');
    expect(shown).toContain('/inventory/dispatch?company=1&amp;view=to_do&amp;kind=ready');
    expect(shown).toContain('All 8 to send');
  });

  it('never says that goods may leave which Accounts holds, and not what holds them', async () => {
    const held = { ...dispatch, holds: ['accounts_to_clear'] };
    answers.by.homeGoodsOut = [{ entityId: 1, rows: [held], count: 1 }];
    const shown = await html(<GoodsOut reach={reach} />);
    expect(shown).toContain('Cannot leave yet. Accounts sees to it');
    expect(shown).not.toMatch(/ready to leave|payment|loan|₹/i);
    // At the counter, for the customer who comes for them.
    const row = (id: string, reason: string | null) => ({
      ...NO_WORDS,
      id,
      entityId: 1,
      name: 'Dinesh Pareek',
      at: '2026-12-23T03:30:00.000Z',
      reason,
    });
    const line = (rows: ReturnType<typeof row>[]) => {
      const parts = [collected(rows, rows.filter((r) => r.reason !== null).length)];
      const [found] = waitingLines(parts);
      if (found === undefined) throw new Error('nothing waits');
      return html(<WaitingLineItem line={found} reach={reach} now={NOW} />);
    };
    const one = await line([row('a', 'accounts_to_clear')]);
    expect(one).toContain('Goods for Dinesh Pareek wait to be collected');
    expect(one).toContain('Cannot leave yet. Accounts sees to it.');
    expect(one).not.toMatch(/payment|loan|₹/i);
    expect(await line([row('a', 'eway_bill_required')])).toContain(
      'They cannot leave yet: E-way bill.',
    );
    expect(await line([row('a', null)])).not.toContain('cannot leave');
    expect(await line([row('a', 'accounts_to_clear'), row('b', null)])).toContain(
      '1 of them cannot leave yet.',
    );
    const listed = await html(
      <WaitingRecord
        kind="dispatches_to_collect"
        row={row('a', 'accounts_to_clear')}
        time="since"
        reach={reach}
        now={NOW}
      />,
    );
    expect(listed).toContain('Cannot leave yet. Accounts sees to it.');
  });

  it('says how many more of two companies there are where no page holds them both', async () => {
    const part = (entityId: number) => ({
      entityId,
      rows: Array.from({ length: 5 }, (_, i) => ({
        ...dispatch,
        entityId,
        id: `d-${String(entityId)}-${String(i)}`,
      })),
      count: 6,
    });
    answers.by.homeGoodsOut = [part(1), part(2)];
    const third = { ...reach, viewed: [1, 2, 3] };
    const shown = await html(<GoodsOut reach={third} />);
    expect(shown).toContain('and 7 more');
    expect(shown).not.toContain('kind=ready');
  });

  it('says when goods come: late by the workshop’s days alone, today, later or with no day', async () => {
    const order = {
      poNo: 'PO/1',
      vendorName: 'Rajdhani Solar',
      hubName: 'Jaipur',
      firstItem: 'Solar panel',
      moreItems: 0,
      daysLate: null,
    };
    answers.by.homeGoodsIn = [
      {
        entityId: 1,
        count: 5,
        late: 1,
        rows: [
          { ...order, id: 'none', expectedAt: null },
          { ...order, id: 'late', expectedAt: '2026-12-14', daysLate: 9, moreItems: 2 },
          { ...order, id: 'was', expectedAt: '2026-12-20' },
          { ...order, id: 'today', expectedAt: '2026-12-23' },
          { ...order, id: 'soon', expectedAt: '2026-12-26' },
        ],
        today: [],
        more: 0,
      },
    ];
    const shown = await html(<GoodsIn reach={reach} />);
    const at = (text: string) => shown.indexOf(text);
    expect(at('9 days late')).toBeGreaterThan(0);
    expect(at('Was due 20-12-2026')).toBeGreaterThan(at('9 days late'));
    expect(at('Expected today')).toBeGreaterThan(at('Was due 20-12-2026'));
    expect(at('Expected 26-12-2026')).toBeGreaterThan(at('Expected today'));
    expect(at('No day given')).toBeGreaterThan(at('Expected 26-12-2026'));
    expect(shown).toContain('Solar panel and 2 more items');
    // Who may not open purchases is not given a way there.
    const closed = await html(<GoodsIn reach={{ ...reach, opens: () => false }} />);
    expect(closed).not.toContain('href=');
  });

  it('shows what is free of the level at the hub that is shortest', async () => {
    const item = {
      entityId: 1,
      itemName: 'PVC pipe',
      unit: 'metre',
      need: 'nothing_ordered',
      waiting: { orders: 0, qty: '0' },
    };
    answers.by.homeRunningLow = [
      {
        entityId: 1,
        items: [
          {
            ...item,
            itemId: 'pipe',
            lowAt: [
              { hubId: 'a', hubName: 'Sikar hub', free: '80.000', reorderLevel: '100.000' },
              { hubId: 'b', hubName: 'Jaipur store', free: '12.000', reorderLevel: '100.000' },
            ],
          },
          {
            ...item,
            itemId: 'pump',
            itemName: 'Pump',
            unit: 'nos',
            need: 'order_waiting',
            waiting: { orders: 2, qty: '3.000' },
            lowAt: [],
          },
        ],
        nextCursor: null,
        count: 2,
        hiddenHubs: [],
      },
    ];
    const shown = await html(<RunningLow reach={reach} />);
    expect(shown).toContain('PVC pipe, Jaipur store');
    expect(shown).toContain('12 of 100 metres');
    expect(shown).toContain('2 orders wait for 3');
    expect(shown).not.toContain('view=low');
  });

  const short = (entityId: number, itemName: string, need: string, free: string) => ({
    entityId,
    itemId: `${String(entityId)}-${itemName}`,
    itemName,
    unit: 'nos',
    need,
    waiting: { orders: 0, qty: '0' },
    lowAt: [{ hubId: 'a', hubName: 'Store', free, reorderLevel: '20.000' }],
  });
  const lowOf = (entityId: number, items: object[], over: object = {}) => ({
    entityId,
    items,
    nextCursor: null,
    count: items.length,
    hiddenHubs: [],
    ...over,
  });

  it('has the most pressing of every company first, and says how many more there are', async () => {
    answers.by.homeRunningLow = [
      lowOf(
        1,
        ['Pump A', 'Pump B', 'Pump C'].map((n) => short(1, n, 'due_in', '9.000')),
        { count: 5, nextCursor: 'more' },
      ),
      lowOf(2, [short(2, 'Valve', 'nothing_ordered', '1.000')]),
    ];
    const both = { ...reach, viewed: [1, 2] };
    const shown = await html(<RunningLow reach={both} />);
    expect(shown.indexOf('Valve, Store')).toBeGreaterThan(0);
    expect(shown.indexOf('Valve, Store')).toBeLessThan(shown.indexOf('Pump A'));
    expect(shown).not.toContain('Pump C');
    expect(shown).toContain('All 6 that run low');
    // A third company that has no part here: no page holds just these two.
    const some = await html(<RunningLow reach={{ ...reach, viewed: [1, 2, 3] }} />);
    expect(some).toContain('and 3 more');
    expect(some).not.toContain('view=low');
    answers.by.homeRunningLow = [
      lowOf(1, [short(1, 'Pump A', 'due_in', '9.000')], { count: 100, nextCursor: 'more' }),
    ];
    expect(await html(<RunningLow reach={reach} />)).toContain('100 or more run low');
  });

  it('says what a count hides of what runs low, and never leaves it out in silence', async () => {
    const hidden = { hiddenHubs: [{ entityId: 1, hubId: 'h', hubName: 'Jaipur store' }] };
    answers.by.homeRunningLow = [lowOf(1, [], hidden)];
    const shown = await html(<RunningLow reach={reach} />);
    expect(shown).toContain(
      'Jaipur store is being counted. The stock being counted is not in this list.',
    );
    answers.by.homeStore = [
      {
        entityId: 1,
        toPick: [],
        figures: { entityId: 1, toPick: 0, noMovement: 0 },
        hiddenByCount: true,
      },
    ];
    expect(await html(<NotMoving reach={reach} companies={companies} />)).toContain(
      'Some shelves are being counted.',
    );
  });

  it('says how far a count is, and gives who counts no button once it waits for its check', async () => {
    const count = {
      entityId: 1,
      hubName: 'Jaipur store',
      startedAt: '2026-12-22T06:00:00.000Z',
    };
    answers.by.homeOpenCounts = [
      {
        entityId: 1,
        rows: [
          { ...count, id: 'done', state: 'review', progress: null },
          {
            ...count,
            id: 'going',
            state: 'counting',
            progress: { itemsInBins: 22, toCount: 6, recountOpen: 2 },
          },
          {
            ...count,
            id: 'new',
            state: 'counting',
            progress: { itemsInBins: 0, toCount: 0, recountOpen: 0 },
          },
        ],
        count: 7,
      },
    ];
    const shown = await html(<StockCounts reach={reach} />);
    expect(shown).toContain('14 of 22 items counted.');
    expect(shown).toContain('Not started yet.');
    // What there is to count comes before what waits for somebody else.
    expect(shown.indexOf('Counted. It waits for its check.')).toBeGreaterThan(
      shown.indexOf('Not started yet.'),
    );
    expect(shown).toContain('All 7 open counts');
    expect(shown.match(/href=/g)).toHaveLength(3);
    // How far one is may not be theirs to know: that is not a count nobody has begun.
    answers.by.homeOpenCounts = [
      { entityId: 1, rows: [{ ...count, id: 'x', state: 'counting', progress: null }], count: 1 },
    ];
    const unknown = await html(<StockCounts reach={reach} />);
    expect(unknown).toContain('It is being counted.');
    expect(unknown).not.toContain('Not started yet.');
  });
});

describe('the Inventory Manager', () => {
  it('has the oldest to pick first and leaves out a figure of nothing', async () => {
    answers.by.homeStore = [
      {
        entityId: 1,
        toPick: [
          { ...dispatch, id: 'new', customerName: 'Shyam Lal', createdAt: NOW.toISOString() },
          dispatch,
        ],
        figures: { entityId: 1, toPick: 9, noMovement: 0 },
        hiddenByCount: false,
      },
    ];
    const shown = await html(<ToPick reach={reach} />);
    expect(shown.indexOf('Balaji Traders')).toBeLessThan(shown.indexOf('Shyam Lal'));
    expect(shown).toContain('All 9 to pick');
    expect(await html(<NotMoving reach={reach} companies={companies} />)).toBe('');
  });

  it('has a figure of its own for each company whose items do not move', async () => {
    const store = (entityId: number, noMovement: number) => ({
      entityId,
      toPick: [],
      figures: { entityId, toPick: 0, noMovement },
      hiddenByCount: false,
    });
    answers.by.homeStore = [store(1, 11), store(2, 1)];
    const shown = await html(<NotMoving reach={reach} companies={companies} />);
    expect(shown).toContain('No movement in 180 days');
    expect(shown).toContain('Shakti Motor Pumps');
    expect(shown).toContain('/inventory/stock?company=2&amp;view=items&amp;only=no_movement');
    expect(shown).toContain('See the 11 items');
    expect(shown).toContain('See the item');
  });
});

const slot = (id: string, from: string, to: string, over: object = {}) => ({
  id,
  projectId: `p-${id}`,
  startsAt: `2026-12-23T${from}:00.000Z`,
  endsAt: `2026-12-23T${to}:00.000Z`,
  state: 'confirmed',
  name: 'Mangal Ram',
  place: 'Sikar',
  step: { key: 'survey', title: null },
  clashes: false,
  gone: null,
  clashesWith: [],
  ...over,
});

describe('the Project Manager', () => {
  const lanes = (visits: object[], away: object[] = []) => [
    {
      entityId: 1,
      day: '2026-12-23',
      visits: visits.length,
      clashing: visits.length,
      lanes: [{ person: { id: 'm', name: 'Mukesh' }, visits, away }],
      moreLanes: 0,
    },
  ];

  it('names the two visits of a clash and opens their day, and never says who is free', async () => {
    answers.by.homeScheduleToday = lanes([
      slot('a', '08:30', '10:00', { clashes: true, clashesWith: ['b'] }),
      slot('b', '09:45', '11:00', { clashes: true, clashesWith: ['a'], place: 'Renwal' }),
    ]);
    const shown = await html(<Clashes reach={reach} />);
    expect(shown).toContain('Mukesh has 2 visits that clash');
    expect(shown).toContain(
      'Sikar, Site survey, 14:00 to 15:30, and Renwal, Site survey, 15:15 to 16:30',
    );
    expect(shown).toContain('/projects/schedule?company=1&amp;tab=day&amp;day=2026-12-23');
    expect(shown).not.toMatch(/free/);
  });

  it('says of one visit that its person is away or cannot be there in time', async () => {
    answers.by.homeScheduleToday = lanes([slot('a', '08:30', '10:00', { clashes: true })]);
    const shown = await html(<Clashes reach={reach} />);
    expect(shown).toContain('Mukesh has a visit that clashes');
    expect(shown).toContain('They are away or busy then, or cannot get there in time.');
    answers.by.homeScheduleToday = lanes([
      slot('a', '08:30', '10:00', { clashes: true, gone: 'left' }),
    ]);
    const left = await html(<Clashes reach={reach} />);
    expect(left).toContain('They no longer work here, so somebody else has to go.');
    expect(left).not.toContain('They are away');
  });

  it('names three clashes and says how many more there are, with the way to the day', async () => {
    const clashing = (count: number) =>
      Array.from({ length: count }, (_, i) =>
        slot(`c${String(i)}`, `0${String(i)}:30`, '20:00', { clashes: true }),
      ).map((v, i) => ({ ...v, startsAt: `2026-12-23T1${String(i)}:00:00.000Z` }));
    answers.by.homeScheduleToday = lanes(clashing(7));
    const shown = await html(<Clashes reach={reach} />);
    expect(shown.match(/Mukesh has a visit that clashes/g)).toHaveLength(6);
    expect(shown).toContain('4 more clashes today');
    expect(shown.match(/<li/g)).toHaveLength(4);
    expect(shown.match(/tab=day&amp;day=2026-12-23/g)).toHaveLength(4);
    answers.by.homeScheduleToday = lanes(clashing(3));
    expect(await html(<Clashes reach={reach} />)).not.toContain('more clash');
  });

  it('says how many of tomorrow’s visits it leaves out, with a link or in words', async () => {
    const day = (entityId: number, count: number) => ({
      ...lanes(
        Array.from({ length: count }, (_, i) =>
          slot(`${String(entityId)}-${String(i)}`, '04:30', '06:00'),
        ),
      )[0],
      entityId,
    });
    answers.by.homeScheduleTomorrow = [day(1, 9)];
    expect(await html(<Tomorrow reach={reach} />)).toContain('All 9 visits');
    answers.by.homeScheduleTomorrow = [day(1, 5), day(2, 7)];
    const both = await html(<Tomorrow reach={{ ...reach, viewed: [1, 2] }} />);
    expect(both).toContain('and 6 more');
    // A crew nobody is in yet has a visit all the same.
    answers.by.homeScheduleTomorrow = [{ ...day(1, 0), visits: 1, lanes: [] }];
    const crew = await html(<Tomorrow reach={reach} />);
    expect(crew).toContain('1 visit is booked, and nobody is in its crew yet.');
    expect(crew).toContain('Open the schedule');
    expect(crew).not.toContain('No visit is booked');
  });

  it('says of a visit of tomorrow that it is not confirmed yet', async () => {
    answers.by.homeScheduleTomorrow = lanes([slot('a', '04:30', '06:00', { state: 'proposed' })]);
    const shown = await html(<Tomorrow reach={reach} />);
    expect(shown).toContain('10:00 to 11:30');
    expect(shown).toContain('Not confirmed yet');
    answers.by.homeScheduleTomorrow = lanes([]);
    expect(await html(<Tomorrow reach={reach} />)).toContain('No visit is booked for tomorrow.');
  });

  it('has each stage as the way to its projects, and no chart of nothing', async () => {
    const lane = (key: string, count: number) => ({
      flow: 'surya_ghar',
      key,
      title: null,
      count,
      late: 0,
    });
    answers.by.homeStages = [
      { entityId: 1, lanes: [lane('feasibility', 4), lane('agreement', 0)] },
    ];
    const shown = await html(<Stages reach={reach} />);
    expect(shown).toContain('4 projects are under way.');
    expect(shown).toContain('view=going&amp;company=1&amp;step=');
    expect(shown).not.toContain('Agreement');
    answers.by.homeStages = [{ entityId: 1, lanes: [lane('feasibility', 0)] }];
    expect(await html(<Stages reach={reach} />)).toBe('');
  });

  it('has the projects whose steps nobody has started first, and counts them', async () => {
    const lane = (key: string | null, count: number) => ({
      flow: 'surya_ghar',
      key,
      title: null,
      count,
      late: 0,
    });
    answers.by.homeStages = [{ entityId: 1, lanes: [lane(null, 4), lane('feasibility', 2)] }];
    const shown = await html(<Stages reach={reach} />);
    expect(shown).toContain('6 projects are under way.');
    expect(shown.indexOf('Subsidy steps not started')).toBeGreaterThan(0);
    expect(shown.indexOf('Subsidy steps not started')).toBeLessThan(shown.indexOf('Feasibility'));
    expect(shown).toContain(
      laneHref({ flow: 'surya_ghar', key: null }, { company: '1' }).replaceAll('&', '&amp;'),
    );
    answers.by.homeStages = [{ entityId: 1, lanes: [lane(null, 1)] }];
    expect(await html(<Stages reach={reach} />)).toContain('1 project is under way.');
  });

  it('counts the team at work', async () => {
    answers.by.homeTeamToday = [
      {
        entityId: 1,
        day: '2026-12-23',
        total: 7,
        atWork: 6,
        goneHome: 0,
        onLeave: 1,
        dayOff: 0,
        startsLater: 0,
        noShift: 0,
        notIn: { count: 0 },
      },
    ];
    const shown = await html(<TeamToday reach={reach} />);
    expect(shown).toContain('6 of 7');
    expect(shown).not.toContain('Not expected now');
  });

  it('says of everybody where they are, so that the lines add up to all', async () => {
    answers.by.homeTeamToday = [
      {
        entityId: 1,
        day: '2026-12-23',
        total: 36,
        atWork: 24,
        goneHome: 2,
        onLeave: 0,
        dayOff: 0,
        startsLater: 1,
        noShift: 1,
        notIn: { count: 8 },
      },
    ];
    expect(await html(<TeamToday reach={reach} />)).toMatch(
      /24 of 36.*Not in yet.*>8<.*Not expected now.*>4</s,
    );
  });
});

describe('the Field Engineer', () => {
  const visits = (marks: object[], next: object[] = [], moreNext = 0) => ({
    entityId: 1,
    lane: { lane: 'visits', entityId: 1, person: null, marks, more: 0, late: 0 },
    next,
    moreNext,
  });
  const mark = (id: string, from: string, to: string, over: object = {}) => ({
    ...slot(id, from, to),
    opens: `p-${id}`,
    allDay: false,
    tone: 'to_come',
    number: null,
    who: null,
    accountId: null,
    ...over,
  });

  it('has what the job of this hour needs as facts, with no button', async () => {
    answers.by.homeFieldDay = [
      {
        entityId: 1,
        visits: visits([mark('now', '05:00', '07:30')]),
        jobs: [
          {
            entityId: 1,
            projectId: 'p-now',
            goods: [
              {
                dispatchNo: 7,
                state: 'delivered',
                departedAt: '2026-12-22T06:00:00.000Z',
                deliveredAt: '2026-12-22T11:00:00.000Z',
              },
            ],
            check: { step: { key: 'installation', title: null }, points: 24, sent: null },
          },
        ],
      },
    ];
    const shown = await html(<JobNeeds />);
    expect(shown).toContain('Done in the field app');
    expect(shown).toContain('At the site since 22-12-2026');
    expect(shown).toContain('24 points to fill in');
    expect(shown).not.toContain('href=');
  });

  it('keeps a job that runs over, and says that it is not marked done yet', async () => {
    answers.by.homeFieldDay = [
      {
        entityId: 1,
        visits: visits([mark('over', '03:00', '05:00', { tone: 'late' })]),
        jobs: [{ entityId: 1, projectId: 'p-over', goods: [], check: null }],
      },
    ];
    expect(await jobTitle()).toBe('Site survey, Sikar, not marked done yet');
    const shown = await html(<JobNeeds />);
    expect(shown).toContain('It was to end at 10:30. Not marked done yet.');
    expect(shown).toContain('No goods have left the store for this job.');
    expect(shown).not.toContain('No visit');
    expect(await html(await OpenJobButton())).toContain('p-over');
  });

  it('never says that a job needs nothing where they may not read what it needs', async () => {
    answers.by.homeFieldDay = [
      {
        entityId: 1,
        visits: visits([mark('now', '05:00', '07:30', { name: null, place: null })]),
        jobs: [],
      },
    ];
    const shown = await html(<JobNeeds />);
    expect(shown).toContain('do not show for you here. Ask the Project Manager about them.');
    expect(shown).not.toMatch(/No goods|no checklist/);
    // The project does not open for them either.
    expect(await OpenJobButton()).toBeNull();
    answers.by.homeFieldDay = [];
    expect(await html(<JobNeeds />)).toBe('');
  });

  it('says how many visits come after those it names', async () => {
    const next = Array.from({ length: 6 }, (_, i) => ({
      ...mark(`n${String(i)}`, '05:00', '07:00'),
      startsAt: `2026-12-2${String(4 + (i % 5))}T04:30:00.000Z`,
    }));
    answers.by.homeFieldDay = [{ entityId: 1, visits: visits([], next, 3), jobs: [] }];
    expect(await html(<NextVisits reach={reach} />)).toContain('and 4 more');
    answers.by.homeFieldDay = [{ entityId: 1, visits: visits([], next.slice(0, 5)), jobs: [] }];
    expect(await html(<NextVisits reach={reach} />)).not.toContain('more');
  });

  it('says when the next visit is on a day with none left', async () => {
    answers.by.homeFieldDay = [
      {
        entityId: 1,
        visits: visits(
          [mark('done', '03:00', '04:00', { tone: 'done' })],
          [{ ...mark('next', '05:00', '07:00'), startsAt: '2026-12-26T04:30:00.000Z' }],
        ),
        jobs: [],
      },
    ];
    expect(await html(<JobNeeds />)).toContain('No visit of yours is left today');
    expect(await html(<JobNeeds />)).toContain('Your next visit is on 26-12-2026 at 10:00.');
    expect(await html(<NextVisits reach={reach} />)).toContain('Saturday 26-12-2026');
  });

  it('adds up what is on its way to them', async () => {
    answers.by.homeOwnWork = [
      {
        month: { totals: { daysPresent: 18, onLeave: 1, waitingReview: 1 }, days: [] },
        claims: { waiting: ['420.00', '80.50'], toPay: '860.00', toPayCount: 1 },
      },
    ];
    const shown = await html(<OwnWork reach={reach} />);
    expect(shown).toContain('18');
    expect(shown).toContain('₹860');
    expect(shown).toContain('₹500.50');
    // A figure of nothing is left out, and a part with none of them.
    answers.by.homeOwnWork = [
      {
        month: { totals: { daysPresent: 2, onLeave: 0, waitingReview: 0 }, days: [] },
        claims: { waiting: [], toPay: '0.00', toPayCount: 0 },
      },
    ];
    const little = await html(<OwnWork reach={reach} />);
    expect(little).toContain('Days at work');
    expect(little).not.toMatch(/Days on leave|₹/);
  });
});

describe('Accounts', () => {
  it('has who to ask first, the longest late first, with the order and the last reminder', async () => {
    const row = {
      accountId: 'a',
      name: 'Jai Bhawani Pumps',
      order: { id: 'o', soNo: 'SO-1093' },
      orders: 1,
      oldestDueOn: '2026-10-13',
      daysLate: 71,
      lastReminderOn: '2026-10-20',
      owed: '60000.00',
    };
    answers.by.homeWhoToAsk = [
      {
        entityId: 1,
        customers: 7,
        pastDue: '410000.00',
        rows: [
          {
            ...row,
            accountId: 'b',
            name: 'Ramesh Choudhary',
            order: null,
            orders: 2,
            daysLate: 5,
            lastReminderOn: null,
          },
          row,
        ],
      },
    ];
    const shown = await html(<WhoToAsk reach={reach} />);
    expect(shown.indexOf('Jai Bhawani Pumps')).toBeLessThan(shown.indexOf('Ramesh Choudhary'));
    expect(shown).toContain('SO-1093, due on 13-10-2026');
    expect(shown).toContain('71 days');
    expect(shown).toContain('2 orders, the first due on 13-10-2026');
    expect(shown).toContain('None yet');
    expect(shown).toContain('All 7 customers');
    expect(shown).toContain('/finance/ageing/a?');
    // Payments come from Tally: nothing here records one.
    expect(shown).not.toMatch(/record a payment/i);
  });

  it('leaves out who to ask when nobody is late, since the money to come in says so', async () => {
    answers.by.homeWhoToAsk = [{ entityId: 1, customers: 0, pastDue: '0.00', rows: [] }];
    expect(await html(<WhoToAsk reach={reach} />)).toBe('');
  });

  it('has the dealers furthest over their limit first, of every company', async () => {
    const dealer = (name: string, overBy: string) => ({
      id: name,
      name,
      creditLimit: '100000.00',
      amount: '100000.00',
      overBy,
    });
    answers.by.homeDealersOver = [
      {
        entityId: 1,
        count: 3,
        rows: [dealer('Near', '29000.00'), dealer('Nearer', '15000.00'), dealer('Last', '9.00')],
      },
      { entityId: 2, count: 2, rows: [dealer('Far', '119000.00'), dealer('Farther', '9500.50')] },
    ];
    const shown = await html(<DealersOver reach={{ ...reach, viewed: [1, 2] }} />);
    const places = ['Far', 'Near', 'Nearer'].map((n) => shown.indexOf(`>${n}<`));
    expect(places.every((p) => p > 0)).toBe(true);
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(shown).not.toMatch(/>Last<|>Farther</);
    expect(shown).toContain('See all 5');
  });

  it('leaves the dealers out when none is over', async () => {
    answers.by.homeDealersOver = [{ entityId: 1, count: 0, rows: [] }];
    expect(await html(<DealersOver reach={reach} />)).toBe('');
  });
});

describe('HR', () => {
  it('has each leave with its days, what is left of it and who else is away, never why', async () => {
    const leave = (id: string, name: string, days: number, over: object = {}) => ({
      row: { id, name, at: '2026-12-22T06:00:00.000Z', from: '2026-12-28', to: '2026-12-29' },
      beside: { id, days, left: 6, away: { count: 0, names: [] as string[] }, ...over },
    });
    const all = [
      leave('1', 'Aman', 2),
      leave('2', 'Farida', 1, { away: { count: 5, names: ['Yusuf', 'Tara', 'Rakesh'] } }),
    ];
    answers.by.homeLeaves = [
      {
        waiting: { entityId: 1, count: 2, rows: all.map((l) => l.row) },
        beside: all.map((l) => l.beside),
      },
    ];
    const shown = await html(<LeavesAsked reach={reach} primary />);
    expect(shown).toContain('Aman asked for 2 days of leave');
    expect(shown).toContain(
      '28-12-2026 to 29-12-2026. 6 days left to take. Nobody else is away then.',
    );
    expect(shown).toContain('Yusuf, Tara, Rakesh and 2 more are away then.');
    // Who has taken more than they had.
    const over = leave('3', 'Rakesh', 1, { left: -2 });
    answers.by.homeLeaves = [
      { waiting: { entityId: 1, count: 1, rows: [over.row] }, beside: [over.beside] },
    ];
    expect(await html(<LeavesAsked reach={reach} primary />)).toContain(
      '2 days over what they have.',
    );
  });

  it('has who is not in yet with their role and when the shift began', async () => {
    answers.by.homeStaffToday = [
      {
        people: {
          entityId: 1,
          total: 5,
          notIn: {
            count: 3,
            at: '2026-12-23T03:30:00.000Z',
            rows: [
              { id: 'e1', name: 'Rakesh', at: '2026-12-23T03:30:00.000Z' },
              { id: 'e2', name: 'Tara', at: '2026-12-23T04:00:00.000Z' },
              { id: 'e3', name: 'Yusuf', at: '2026-12-23T04:30:00.000Z' },
            ],
          },
        },
        roles: [
          { employeeId: 'e1', roleKey: 'store_manager' },
          { employeeId: 'e3', roleKey: null },
        ],
      },
    ];
    const shown = await html(<NotInYet reach={reach} companies={companies} />);
    expect(shown).toContain('Store Manager');
    // Tara alone, once in the table and once in its form on a phone.
    expect(shown.match(/Does not sign in/g)).toHaveLength(2);
    // Yusuf signs in for another company: that is no person without a sign-in.
    expect(shown).toContain('No role in this company');
    expect(shown).toContain('09:00');
    // One company alone is not named on every row.
    expect(shown).not.toContain('Shakti Supreme');
  });

  it('says on a company’s first day that nobody is on the staff, not that everybody is in', async () => {
    const nobody = (total: number) => [
      { people: { entityId: 1, total, notIn: { count: 0, at: null, rows: [] } }, roles: [] },
    ];
    answers.by.homeStaffToday = nobody(0);
    const first = await html(<NotInYet reach={reach} companies={companies} />);
    expect(first).toContain('No one is on the staff list yet.');
    expect(first).not.toContain('Everybody');
    answers.by.homeStaffToday = nobody(3);
    expect(await html(<NotInYet reach={reach} companies={companies} />)).toContain(
      'Everybody whose shift has begun is in.',
    );
    // No month before the first record, so nothing of one to close.
    answers.by.homeHrMonth = [
      { entityId: 1, month: '2026-11', stock: null, incentives: null, salarySheet: null },
    ];
    expect(await html(<MonthEnd section="hr" reach={reach} companies={companies} />)).toBe('');
  });

  it('names its company in the title where others are viewed as well', async () => {
    answers.by.homeHrMonth = [
      {
        entityId: 2,
        month: '2026-11',
        stock: null,
        incentives: { confirmed: null },
        salarySheet: null,
      },
    ];
    const several = { ...reach, viewed: [1, 2] };
    expect(await html(<MonthEnd section="hr" reach={several} companies={companies} />)).toContain(
      'Month end, Shakti Motor Pumps',
    );
    expect(await html(<MonthEnd section="hr" reach={reach} companies={companies} />)).not.toContain(
      'Month end,',
    );
  });

  it('says what the month that has ended still needs, with a button only for what is to be done', async () => {
    const month = { entityId: 1, month: '2026-11', stock: null };
    answers.by.homeHrMonth = [
      { ...month, incentives: { confirmed: false }, salarySheet: { madeAt: null } },
    ];
    const open = await html(<MonthEnd section="hr" reach={reach} companies={companies} />);
    expect(open).toContain('December 2026 ends in 8 days. It can be closed from 01-01-2027.');
    expect(open).toContain('November 2026 waits for you to confirm it.');
    expect(open.match(/href=/g)).toHaveLength(2);
    answers.by.homeHrMonth = [
      {
        ...month,
        incentives: { confirmed: true },
        salarySheet: { madeAt: '2026-12-03T06:00:00.000Z' },
      },
    ];
    const done = await html(<MonthEnd section="hr" reach={reach} companies={companies} />);
    expect(done).toContain('November 2026 was made on 03-12-2026.');
    expect(done).not.toContain('href=');
  });

  it('says a step once where it stands alike in several companies, each by its name', async () => {
    answers.by.homeHrMonth = [1, 2].map((entityId) => ({
      entityId,
      month: '2026-11',
      stock: null,
      incentives: { confirmed: null },
      salarySheet: { madeAt: null },
    }));
    const shown = await html(<MonthEnd section="hr" reach={reach} companies={companies} />);
    expect(shown).toContain('November 2026 is not made yet. Shakti Supreme, Shakti Motor Pumps.');
    expect(shown.match(/href=/g)).toHaveLength(1);
    expect(shown).toContain('Make: Salary sheet, Shakti Supreme');
  });

  it('tells Accounts of the stock to record and that the sheet comes from HR', async () => {
    answers.by.homeAccountsMonth = [
      {
        entityId: 1,
        month: '2026-11',
        stock: { months: 2, oldest: '2026-10' },
        incentives: null,
        salarySheet: { madeAt: null },
      },
    ];
    const shown = await html(<MonthEnd section="accounts" reach={reach} companies={companies} />);
    expect(shown).toContain('October 2026 is not recorded yet. One later month waits too.');
    expect(shown).toContain('/finance/stock-valuation/new?company=1&amp;month=2026-10');
    expect(shown).toContain('November 2026 has not come from HR yet.');
    expect(shown).not.toContain('Incentives');
  });
});
