import { LOW_STOCK_NEEDS, type HomeMarkDto, type HomeScheduledVisitDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  addLanes,
  addSummed,
  atWorkToday,
  byNeed,
  clashesOf,
  comingVisit,
  currentVisit,
  daysToMonthEnd,
  engineerLanes,
  isOn,
  isOver,
  listCompany,
  visitsOf,
  type DayOfVisits,
  alike,
} from './home-work';

// 11:00 in India on a Wednesday.
const NOW = new Date('2026-12-23T05:30:00.000Z');
const at = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000).toISOString();

const mark = (id: string, from: number, to: number | null, o: Partial<HomeMarkDto> = {}) => ({
  id,
  opens: `project-${id}`,
  startsAt: at(from),
  endsAt: to === null ? null : at(to),
  allDay: false,
  tone: 'to_come' as const,
  number: null,
  name: null,
  place: null,
  who: null,
  step: null,
  accountId: null,
  ...o,
});

const visit = (
  id: string,
  from: number,
  to: number,
  o: Partial<HomeScheduledVisitDto> = {},
): HomeScheduledVisitDto => ({
  id,
  projectId: `project-${id}`,
  startsAt: at(from),
  endsAt: at(to),
  state: 'confirmed',
  name: 'Mangal Ram',
  place: 'Dudu',
  step: { key: 'survey', title: null },
  clashes: false,
  gone: null,
  clashesWith: [],
  ...o,
});

const day = (
  entityId: number,
  lanes: [name: string, visits: HomeScheduledVisitDto[], away?: boolean][],
): DayOfVisits => ({
  entityId,
  lanes: lanes.map(([name, visits, away]) => ({
    person: { id: name.toLowerCase(), name },
    visits,
    away: away === true ? [{ startsAt: at(-20), endsAt: at(20) }] : [],
  })),
});

describe('the engineer’s job', () => {
  it('is the visit of this hour, before one still to come', () => {
    const marks = [mark('later', 3, 4), mark('now', -1, 1)];
    expect(currentVisit(marks, NOW)?.id).toBe('now');
    expect(isOn(marks[1] ?? mark('x', 0, 0), NOW)).toBe(true);
  });

  it('is the next one today when none is on, and says so', () => {
    const next = currentVisit([mark('last', 5, 6), mark('next', 1, 2)], NOW);
    expect(next?.id).toBe('next');
    expect(isOn(next ?? mark('x', 0, 0), NOW)).toBe(false);
  });

  it('stays the one that runs over until the next begins, or it is marked done', () => {
    const over = mark('over', -3, -1, { tone: 'late' });
    expect(currentVisit([over], NOW)?.id).toBe('over');
    expect(isOver(over, NOW)).toBe(true);
    // The next has not begun yet, and is the one that comes.
    const marks = [over, mark('next', 1, 2), mark('last', 4, 5)];
    expect(currentVisit(marks, NOW)?.id).toBe('over');
    expect(comingVisit(marks, NOW)?.id).toBe('next');
    // It begins: the engineer is there now, whatever was not marked.
    expect(currentVisit(marks, new Date(NOW.getTime() + 3_600_000))?.id).toBe('next');
    expect(currentVisit([{ ...over, tone: 'done' as const }, mark('next', 1, 2)], NOW)?.id).toBe(
      'next',
    );
  });

  it('is never one that is done, nor one before another that has begun', () => {
    const done = mark('done', -1, 1, { tone: 'done' });
    expect(currentVisit([mark('passed', -3, -2, { tone: 'late' }), done], NOW)).toBeUndefined();
    expect(currentVisit([], NOW)).toBeUndefined();
  });

  it('is on from its start while it has no end', () => {
    expect(currentVisit([mark('open', -2, null)], NOW)?.id).toBe('open');
  });
});

describe('the team’s day of visits', () => {
  it('puts whoever has a clash first, then the next hour, then who is away', () => {
    const { lanes, more } = engineerLanes(
      [
        day(1, [
          ['Vikram', [], true],
          ['Suresh', [visit('a', 2, 3)]],
          ['Asha', [visit('b', 1, 2)]],
          ['Mukesh', [visit('c', 4, 5, { clashes: true }), visit('d', 4.5, 6, { clashes: true })]],
        ]),
      ],
      NOW,
    );
    expect(lanes.map((l) => l.person.name)).toEqual(['Mukesh', 'Asha', 'Suresh', 'Vikram']);
    expect(more).toBe(0);
  });

  it('names six people and counts the rest', () => {
    const many = Array.from({ length: 9 }, (_, i): [string, HomeScheduledVisitDto[]] => [
      `Person ${String(i)}`,
      [visit(`v${String(i)}`, i / 10, 3)],
    ]);
    const { lanes, more } = engineerLanes([day(1, many)], NOW);
    expect(lanes).toHaveLength(6);
    expect(more).toBe(3);
  });

  it('gives them eight rows of marks together, so that what needs somebody stays in sight', () => {
    // Three visits at once are three rows, so two people take six and a third has no room.
    const busy = Array.from({ length: 4 }, (_, i): [string, HomeScheduledVisitDto[]] => [
      `Person ${String(i)}`,
      [1, 1.5, 2].map((h, k) => visit(`v${String(i)}-${String(k)}`, h + i / 100, h + 3)),
    ]);
    const { lanes, more } = engineerLanes([day(1, busy)], NOW);
    expect(lanes.map((l) => l.person.name)).toEqual(['Person 0', 'Person 1']);
    expect(more).toBe(2);
  });

  it('keeps three marks a person: the clashes and what is to come before what is done', () => {
    const visits = [
      visit('done', -3, -2, { state: 'done' }),
      visit('early', 0.5, 1),
      visit('clash', 5, 6, { clashes: true }),
      visit('late', 7, 8),
    ];
    const [lane] = engineerLanes([day(1, [['Suresh', visits]])], NOW).lanes;
    expect(lane?.visits.map((v) => v.id)).toEqual(['early', 'clash', 'late']);
    expect(lane?.more).toBe(1);
  });

  it('gives a person of two companies one lane, each visit with its own company', () => {
    const days = [
      day(1, [['Suresh', [visit('a', 2, 3)]]]),
      day(2, [['Suresh', [visit('b', 1, 2)]]]),
    ];
    const { lanes } = engineerLanes(days, NOW);
    expect(lanes).toHaveLength(1);
    expect(lanes[0]?.visits.map((v) => [v.id, v.entityId])).toEqual([
      ['b', 2],
      ['a', 1],
    ]);
  });
});

describe('clashes', () => {
  it('has a line for each run of visits that touch, not one for the person', () => {
    const clash = (id: string, from: number, to: number, ...others: string[]) =>
      visit(id, from, to, { clashes: true, clashesWith: others });
    const own = [
      clash('a', 1, 2, 'b'),
      clash('b', 1.5, 2.5, 'a'),
      clash('c', 5, 6, 'd'),
      clash('d', 5.5, 7, 'c', 'e'),
      clash('e', 6.5, 8, 'd'),
      // Away then, or a visit of another company this reader does not see.
      clash('alone', 9, 10, 'elsewhere'),
    ];
    expect(
      clashesOf([day(1, [['Suresh', own]])], NOW).map((c) => c.visits.map((v) => v.id)),
    ).toEqual([['a', 'b'], ['c', 'd', 'e'], ['alone']]);
  });

  it('names both visits once, whoever goes on them', () => {
    const pair = [
      visit('a', 1, 2, { clashes: true, clashesWith: ['b'] }),
      visit('b', 1.5, 3, { clashes: true, clashesWith: ['a'] }),
    ];
    const clashes = clashesOf(
      [
        day(1, [
          ['Suresh', pair],
          ['Mukesh', pair],
        ]),
      ],
      NOW,
    );
    expect(clashes).toHaveLength(1);
    expect(clashes[0]?.names).toEqual(['Suresh', 'Mukesh']);
    expect(clashes[0]?.visits.map((v) => v.id)).toEqual(['a', 'b']);
  });

  it('leaves out a clash that is over', () => {
    expect(clashesOf([day(1, [['Suresh', [visit('a', -3, -2, { clashes: true })]]])], NOW)).toEqual(
      [],
    );
  });

  it('keeps one whose person is away then', () => {
    const [clash] = clashesOf(
      [day(1, [['Vikram', [visit('a', 1, 2, { clashes: true })], true]])],
      NOW,
    );
    expect(clash?.visits).toHaveLength(1);
  });
});

describe('sums over the companies', () => {
  it('lists each visit of a day once with everybody on it, by the hour', () => {
    const shared = visit('crew', 2, 3);
    const visits = visitsOf([
      day(1, [
        ['Suresh', [shared]],
        ['Mukesh', [shared, visit('own', 1, 2)]],
      ]),
    ]);
    expect(visits.map((v) => [v.id, v.who])).toEqual([
      ['own', ['Mukesh']],
      ['crew', ['Suresh', 'Mukesh']],
    ]);
  });

  it('adds counts and rupees to the paisa', () => {
    expect(
      addSummed([
        { count: 2, total: '860.50' },
        { count: 1, total: '1200.55' },
      ]),
    ).toEqual({ count: 3, total: '2061.05' });
  });

  it('adds stages of the same key, in their order, those not started first, and leaves out the empty', () => {
    const lane = (key: string | null, count: number) => ({ key, title: null, count });
    expect(
      addLanes([
        { lanes: [lane('feasibility', 2), lane('agreement', 0), lane(null, 3)] },
        { lanes: [lane('feasibility', 1), lane('net_metering', 4)] },
      ]).map((s) => [s.key, s.count]),
    ).toEqual([
      [null, 3],
      ['feasibility', 3],
      ['net_metering', 4],
    ]);
  });

  it('names the company of a link only when there is one', () => {
    const at = (...ids: number[]) => ids.map((entityId) => ({ entityId }));
    const reach = {
      viewed: [3, 4],
      opens: (_: number, screen: string) => screen === 'inventory-dispatch',
    };
    const list = (ids: number[], screen = 'inventory-dispatch') =>
      listCompany(at(...ids), reach, screen);
    expect(list([3])).toEqual({ company: '3' });
    expect(list([3, 4])).toEqual({ company: undefined });
    expect(list([])).toBeUndefined();
    // Three companies viewed and two in the part: no address of the list shows just the two.
    expect(listCompany(at(3, 4), { ...reach, viewed: [3, 4, 5] }, 'inventory-dispatch')).toBe(
      undefined,
    );
    expect(list([3], 'procurement')).toBeUndefined();
  });
});

describe('a person’s own day', () => {
  it('runs from the check-in to now, or to the check-out', () => {
    expect(atWorkToday({ firstInAt: at(-2), lastOutAt: null }, NOW)).toEqual({
      from: 9 * 60,
      to: 11 * 60,
      out: false,
    });
    expect(atWorkToday({ firstInAt: at(-2), lastOutAt: at(-1) }, NOW)).toEqual({
      from: 9 * 60,
      to: 10 * 60,
      out: true,
    });
  });

  it('is unknown without a check-in today', () => {
    expect(atWorkToday(undefined, NOW)).toBeUndefined();
    expect(atWorkToday({ firstInAt: at(-24), lastOutAt: null }, NOW)).toBeUndefined();
  });
});

it('counts the days to the end of the month', () => {
  expect(daysToMonthEnd('2026-12-23')).toBe(8);
  expect(daysToMonthEnd('2027-02-28')).toBe(0);
  expect(daysToMonthEnd('2028-02-28')).toBe(1);
});

it('puts what runs low in the order of Stock’s own list', () => {
  const items = [...LOW_STOCK_NEEDS]
    .reverse()
    .flatMap((need) => ['Valve', 'Cable'].map((itemName) => ({ need, itemName })));
  expect([...items].sort(byNeed)).toEqual(
    LOW_STOCK_NEEDS.flatMap((need) => ['Cable', 'Valve'].map((itemName) => ({ need, itemName }))),
  );
});

describe('alike', () => {
  const step = (title: string, detail: string, company: string, action?: string) => ({
    title,
    detail,
    company,
    ...(action === undefined ? {} : { action }),
  });

  it('puts a step that stands alike in several companies on one line, with a button to do it', () => {
    const lines = alike([
      step('Salary sheet', 'Not made yet.', 'One'),
      step('Incentives', 'Not worked out yet.', 'One'),
      step('Salary sheet', 'Not made yet.', 'Two', 'make two'),
      step('Salary sheet', 'Made.', 'Three'),
    ]);
    expect(lines.map((l) => [l.first.title, l.first.detail, l.companies])).toEqual([
      ['Salary sheet', 'Not made yet.', ['Two', 'One']],
      ['Incentives', 'Not worked out yet.', ['One']],
      ['Salary sheet', 'Made.', ['Three']],
    ]);
    expect(lines[0]?.first.action).toBe('make two');
  });
});
