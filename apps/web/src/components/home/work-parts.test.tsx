import type { HomeReach } from '../../screens/home-waiting';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToReadableStream } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';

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
const { JobNeeds, NextVisits, OwnWork } = await import('./field-engineer');
const { LeavesAsked, NotInYet } = await import('./hr');
const { NotMoving, ToPick } = await import('./inventory-manager');
const { MonthEnd } = await import('./month-end');
const { Clashes, Stages, TeamToday, Tomorrow } = await import('./project-manager');
const { GoodsIn, GoodsOut, RunningLow, StockCounts } = await import('./store-manager');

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
        more: true,
      },
    ];
    const shown = await html(<GoodsOut reach={reach} />);
    expect(shown).toContain('Balaji Traders, Sanganer');
    expect(shown).toContain('SO/7, 6 items');
    expect(shown).toContain('Ready to leave');
    expect(shown).toContain('Held: E-way bill and 1 more');
    expect(shown).toContain('Sikar hub');
    expect(shown).toContain('/inventory/dispatch?company=1&amp;view=to_do&amp;kind=ready');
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
        count: null,
        hiddenHubs: [],
      },
    ];
    const shown = await html(<RunningLow reach={reach} />);
    expect(shown).toContain('PVC pipe, Jaipur store');
    expect(shown).toContain('12 of 100 metres');
    expect(shown).toContain('2 orders wait for 3');
  });

  it('says how far a count is, and gives who counts no button once it waits for its check', async () => {
    const count = { entityId: 1, hubName: 'Jaipur store' };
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
        more: false,
      },
    ];
    const shown = await html(<StockCounts reach={reach} />);
    expect(shown).toContain('14 of 22 items counted.');
    expect(shown).toContain('Not started yet.');
    // What there is to count comes before what waits for somebody else.
    expect(shown.indexOf('Counted. It waits for its check.')).toBeGreaterThan(
      shown.indexOf('Not started yet.'),
    );
    expect(shown.match(/href=/g)).toHaveLength(2);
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
    });
    answers.by.homeStore = [store(1, 11), store(2, 1)];
    const shown = await html(<NotMoving reach={reach} companies={companies} />);
    expect(shown).toContain('No movement in 180 days');
    expect(shown).toContain('Shakti Motor Pumps');
    expect(shown).toContain('/inventory/reports/ageing?company=2&amp;noMovement=1');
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
      slot('a', '08:30', '10:00', { clashes: true }),
      slot('b', '09:45', '11:00', { clashes: true, place: 'Renwal' }),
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
    expect(shown).toContain('They are away then, or cannot get there in time.');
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
    expect(await html(<TeamToday reach={reach} />)).toContain('6 of 7');
  });
});

describe('the Field Engineer', () => {
  const visits = (marks: object[], next: object[] = []) => ({
    entityId: 1,
    lane: { lane: 'visits', entityId: 1, person: null, marks, more: 0, late: 0 },
    next,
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
        job: {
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
      },
    ];
    const shown = await html(<JobNeeds />);
    expect(shown).toContain('Done in the field app');
    expect(shown).toContain('At the site since 22-12-2026');
    expect(shown).toContain('24 points to fill in');
    expect(shown).not.toContain('href=');
  });

  it('says when the next visit is on a day with none left', async () => {
    answers.by.homeFieldDay = [
      {
        entityId: 1,
        visits: visits(
          [mark('done', '03:00', '04:00', { tone: 'done' })],
          [{ ...mark('next', '05:00', '07:00'), startsAt: '2026-12-26T04:30:00.000Z' }],
        ),
        job: null,
      },
    ];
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
  });

  it('has who is not in yet with their role and when the shift began', async () => {
    answers.by.homeStaffToday = [
      {
        people: {
          entityId: 1,
          notIn: {
            count: 2,
            at: '2026-12-23T03:30:00.000Z',
            rows: [
              { id: 'e1', name: 'Rakesh', at: '2026-12-23T03:30:00.000Z' },
              { id: 'e2', name: 'Tara', at: '2026-12-23T04:00:00.000Z' },
            ],
          },
        },
        roles: [{ employeeId: 'e1', roleKey: 'store_manager' }],
      },
    ];
    const shown = await html(<NotInYet reach={reach} companies={companies} />);
    expect(shown).toContain('Store Manager');
    expect(shown).toContain('Does not sign in');
    expect(shown).toContain('09:00');
    // One company alone is not named on every row.
    expect(shown).not.toContain('Shakti Supreme');
  });

  it('says what the month that has ended still needs, with a button only for what is to be done', async () => {
    const month = { entityId: 1, month: '2026-11', stock: null };
    answers.by.homeHrMonth = [{ ...month, incentives: false, salarySheet: { madeAt: null } }];
    const open = await html(<MonthEnd section="hr" reach={reach} companies={companies} />);
    expect(open).toContain('December 2026 ends in 8 days. It can be closed from 01-01-2027.');
    expect(open).toContain('November 2026 waits for you to confirm it.');
    expect(open.match(/href=/g)).toHaveLength(2);
    answers.by.homeHrMonth = [
      { ...month, incentives: true, salarySheet: { madeAt: '2026-12-03T06:00:00.000Z' } },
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
      incentives: null,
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
