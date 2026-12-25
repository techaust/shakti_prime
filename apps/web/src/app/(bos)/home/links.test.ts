import {
  HOME_LANES,
  HomeWaitingDto,
  hasGrant,
  type HomeFirstStepDto,
  type HomeLaneDto,
  type HomeWaitingKind,
  type LibraryReport,
  type PermissionGrant,
  type PermissionKey,
  type Scope,
  type StaffRoleKey,
} from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import { intersectGrants } from '@shakti/domain';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { createElement } from 'react';
import { renderToReadableStream } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../../messages/en.json';
import { NAV_ITEMS } from '../../../nav';
import { DAY_SECTIONS, homeSections, sectionEntities } from '../../../screens/home';
import {
  FIGURE_KINDS,
  homeList,
  KINDS_OF_SECTION,
  LINE_ONLY_KINDS,
} from '../../../screens/home-waiting';
import { homeReach, visibleNav } from '../../../screens/menu-access';
import { movedReportAddress } from '../../../screens/report-addresses';
import { opensReport, REPORT_PATHS } from '../../../screens/report-library';

// Every address on Home leads to a page that opens (docs/runs/phase7/vs-home.md, finding N1). The
// page is drawn whole, with something in every line, lane and figure, for a person of each two
// different roles in two companies; and each address is held against what `screenAccess()` asks:
// the grants held in every company viewed.

const FIRST_STEPS: HomeFirstStepDto[] = [
  { step: 'company_details', missing: ['address'] },
  { step: 'gst_rates', items: 0, withoutRate: 0, anyRate: false, noSplit: [] },
  { step: 'people', active: 0, invited: 0, withoutTeam: 0 },
  { step: 'items' },
  { step: 'price_list', inUse: false, drafts: 0, tiersWithout: [] },
  { step: 'pump_curve', pumps: 2, itemId: null },
  { step: 'hub' },
  { step: 'vendor' },
  { step: 'staff_list', missing: ['shift', 'leave_type', 'person'] },
  { step: 'converter', off: [] },
  { step: 'lead_sources' },
];

const NOW = '2026-12-23T05:30:00.000Z';
const ONE = 3;
const TWO = 4;
const COMPANIES = { [ONE]: 'Agro Solar Hub', [TWO]: 'RCREF' };

const ROLES = [
  'tele_caller_cc',
  'tele_caller_lc',
  'sales_team_lead',
  'general_manager',
  'executive',
  'store_manager',
  'inventory_manager',
  'project_manager',
  'field_engineer',
  'accounts',
  'hr_admin',
] as const satisfies readonly StaffRoleKey[];

interface Held {
  entityId: number;
  entityName: string;
  roleKey: StaffRoleKey;
  grants: PermissionGrant[];
}
const world = vi.hoisted(() => ({
  held: [] as unknown[],
  permissions: [] as unknown[],
  /** How many records each line holds: one opens itself, several their list. */
  count: 2,
}));
const held = () => world.held as Held[];
/** Where a page sends its reader on. */
const Sent = vi.hoisted(
  () =>
    class extends Error {
      constructor(readonly to: string) {
        super(to);
      }
    },
);
/** What the list of dispatches asks for. */
const dispatches = vi.hoisted(() => {
  const none = (data: object) =>
    vi.fn<(input: unknown) => Promise<unknown>>(() => Promise.resolve({ ok: true, data }));
  return {
    listDispatchWork: none({ items: [], nextCursor: null }),
    readDispatchTabs: none({ toDo: 2, onTheRoad: 0, delivered: 0 }),
    listHubNames: none({ hubs: [] }),
    findDispatches: none({ items: [], more: false }),
  };
});

vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(
      createTranslator({ locale: 'en', messages: en, namespace: namespace as 'home' }),
    ),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/home',
  useSearchParams: () => new URLSearchParams(),
  redirect: (to: string) => {
    throw new Sent(to);
  },
}));
vi.mock('../../../actions/stock-work', () => dispatches);
vi.mock('../../../screens/access', async (original) => ({
  ...(await original<object>()),
  screenAccess: () =>
    Promise.resolve({
      principal: {
        id: id(1),
        kind: 'user',
        roleKey: held()[0]?.roleKey,
        entityIds: held().map((e) => e.entityId),
        permissions: world.permissions,
      },
      access: { name: 'A person', entities: held() },
    }),
}));
vi.mock('../../../auth/current-principal', () => ({}));

const id = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const ok = (data: unknown) => () => Promise.resolve({ ok: true, data });
/** An answer for each company where the person has one of these sections. */
const each =
  (sections: readonly (typeof DAY_SECTIONS)[number][], of: (entityId: number) => unknown) => () =>
    Promise.resolve({
      ok: true,
      data: sections.flatMap((s) => sectionEntities(held(), s).flatMap((e) => of(e))),
    });

const CALLER = { id: id(90), name: 'A caller' };
const row = (n: number, entityId: number) => ({
  id: id(entityId * 1000 + n),
  at: '2026-12-22T05:30:00.000Z',
  name: 'A customer',
  days: 1,
  amount: '10.00',
  accountId: id(entityId * 1000 + 500 + n),
  person: CALLER,
});
const waiting = (kind: HomeWaitingKind, entityId: number) => ({
  ...HomeWaitingDto.parse({
    kind,
    entityId,
    count: world.count,
    at: '2026-12-22T05:30:00.000Z',
    time: 'since',
    rows: Array.from({ length: world.count }, (_, n) => row(n, entityId)),
    next: null,
  }),
  people: [{ person: CALLER, count: world.count, first: 0, at: '2026-12-23T04:30:00.000Z' }],
});
const lane = (key: HomeLaneDto['lane'], entityId: number, person: typeof CALLER | null = null) => ({
  lane: key,
  entityId,
  person,
  marks: [
    {
      id: id(entityId * 1000 + 700 + HOME_LANES.indexOf(key)),
      opens: id(entityId * 1000 + 800),
      startsAt: '2026-12-23T07:30:00.000Z',
      endsAt: null,
      allDay: false,
      tone: 'to_come',
      number: '1',
      name: 'A customer',
      place: 'A village',
      who: null,
      step: null,
      accountId: id(entityId * 1000 + 801),
    },
  ],
  more: 4,
  late: 0,
});
const LANES_OF = {
  caller: ['callbacks'],
  converter: ['callbacks', 'quotes'],
  lead: ['callbacks'],
  manager: ['visits', 'left', 'to_leave'],
  executive: ['visits', 'left', 'to_leave'],
  store: ['callbacks', 'left', 'to_leave'],
  inventory: ['left', 'to_leave'],
  project: [],
  field: ['visits'],
  accounts: [],
  hr: [],
} as const satisfies Record<(typeof DAY_SECTIONS)[number], readonly HomeLaneDto['lane'][]>;
const queue = (entityId: number) => ({
  callerId: CALLER.id,
  callerName: CALLER.name,
  entityId,
  waiting: 3,
  due: world.count,
  late: 0,
  callsToday: 1,
});

const people = (entityId: number) => ({
  entityId,
  day: '2026-12-23',
  total: 5,
  atWork: 3,
  goneHome: 0,
  onLeave: 0,
  dayOff: 0,
  startsLater: 0,
  noShift: 0,
  notIn: waiting('people_not_in', entityId),
});

// Somebody whose roles go, one to suspend and one the night closed, in each company viewed.
vi.mock('../../../actions/hr', () => ({
  listLeftSignIns: () =>
    Promise.resolve({
      ok: true,
      data: {
        more: false,
        people: [true, false].map((onStaffElsewhere, n) => ({
          userId: id(60 + n),
          name: `Somebody who left ${String(n)}`,
          companies: held().map((e) => ({
            entityId: e.entityId,
            roleKey: 'field_engineer',
            employeeId: id(e.entityId * 1000 + 61 + n),
            leftOn: '2026-12-20',
          })),
          onStaffElsewhere,
          takenOff: false,
          canChangeAccess: true,
        })),
      },
    }),
  listNightClosed: () =>
    Promise.resolve({
      ok: true,
      data: held().map((e) => ({
        entityId: e.entityId,
        userId: id(63),
        name: 'Closed at night',
        employeeId: id(e.entityId * 1000 + 63),
        backOnStaff: false,
        stillClosed: true,
        canChangeAccess: true,
      })),
    }),
}));
vi.mock('../../../actions/support', () => ({ testNow: () => Promise.resolve(new Date(NOW)) }));
vi.mock('../../../actions/agents', () => ({
  // As the action does: refused without the grant in every company viewed.
  inboxCount: () =>
    Promise.resolve(
      hasGrant(world.permissions as PermissionGrant[], 'agents.inbox.act', 'own')
        ? { ok: true, data: { open: 3 } }
        : { ok: false, error: 'forbidden' },
    ),
}));
vi.mock('../../../actions/home-day', () => ({
  homeWaiting: () =>
    Promise.resolve({
      ok: true,
      data: DAY_SECTIONS.flatMap((s) =>
        sectionEntities(held(), s).flatMap((e) =>
          [...KINDS_OF_SECTION[s], ...(LINE_ONLY_KINDS[s] ?? [])].map((kind) => waiting(kind, e)),
        ),
      ),
    }),
  homeWaitingList: ({ kind, entityId }: { kind: HomeWaitingKind; entityId: number }) =>
    ok(waiting(kind, entityId))(),
  homeDayLanes: () =>
    Promise.resolve({
      ok: true,
      data: {
        lanes: DAY_SECTIONS.flatMap((s) =>
          sectionEntities(held(), s).flatMap((e) =>
            LANES_OF[s].map((key) => lane(key, e, s === 'lead' ? CALLER : null)),
          ),
        ),
        next: (['caller', 'converter', 'store'] as const)
          .flatMap((s) => sectionEntities(held(), s))
          .map((e) => ({ ...HomeWaitingDto.shape.rows.element.parse(row(9, e)), entityId: e })),
        moreCallers: 2,
      },
    }),
  // A company that lacks everything, for whoever may mend it and whoever waits for it.
  homeFirstSteps: () =>
    Promise.resolve({
      ok: true,
      data: {
        coversGroup: true,
        parts: held().map(({ entityId }) => ({
          entityId,
          steps: FIRST_STEPS,
          ownLeads: { off: true, notSet: true },
          onStaffList: false,
        })),
      },
    }),
  homeTeamQueues: each(['lead'], queue),
  homeSteps: each(['converter'], (entityId) => ({
    asOf: NOW,
    truncated: false,
    actions: [],
    leads: Array.from({ length: 7 }, (_, n) => ({
      opportunityId: id(entityId * 1000 + n),
      entityId,
      accountId: id(entityId * 1000 + 500 + n),
      customerName: `Customer ${String(n)}`,
      village: null,
      segment: 'farmer_pumps',
      state: 'open',
      needsQuote: false,
      sizing: 'current',
      stageSince: NOW,
      nextCall: { kind: 'callback', dueAt: '2026-12-23T04:30:00.000Z' },
      quote: null,
      heldOrder: null,
    })),
  })),
  homeWeeks: each(['manager'], (entityId) => ({
    entityId,
    from: '2026-12-21',
    lastFrom: '2026-12-14',
    days: 3,
    ordersConfirmed: { thisWeek: 2, lastWeek: 1 },
    firstCallLimitSet: true,
    firstCallsInTime: null,
    visitsDone: null,
    dispatchesDelivered: null,
  })),
  homePeopleToday: each(['manager'], people),
  homeOrdersMonth: each(['executive'], (entityId) => ({
    entityId,
    month: '2026-12-01',
    lastMonth: '2026-11-01',
    today: 23,
    thisMonthDays: [{ day: 2, orders: 1, value: '10.00' }],
    lastMonthDays: [],
    toDate: { thisMonth: { orders: 1, value: '10.00' }, lastMonth: { orders: 0, value: '0.00' } },
  })),
  homePastDues: (section: 'executive' | 'accounts') =>
    each([section], (entityId) => ({
      ...waiting('customers_past_due', entityId),
      asOf: '2026-12-23',
      amount: '20.00',
      bucketDays: [30, 60, 90],
      buckets: { first: '20.00', second: '0.00', third: '0.00', beyond: '0.00' },
    }))(),
  homeProjectsLate: each(['executive'], (entityId) => waiting('projects_late', entityId)),
}));
/** Rows of a part: more of them than it shows, so that each has the way to its list. */
const MANY = 12;
const many = (of: (n: number) => unknown) => Array.from({ length: MANY }, (_, n) => of(n));
const dispatch = (entityId: number) => (n: number) => ({
  id: id(entityId * 1000 + n),
  entityId,
  dispatchNo: n,
  soNo: 'SO-1',
  customerName: 'A customer',
  place: 'A village',
  toHubName: null,
  createdAt: '2026-12-22T05:30:00.000Z',
  lines: 3,
  linesPicked: 1,
  holds: [],
});
const mark = (entityId: number, n: number, over: object = {}) => ({
  id: id(entityId * 1000 + 700 + n),
  opens: id(entityId * 1000 + 800 + n),
  startsAt: '2026-12-23T05:00:00.000Z',
  endsAt: '2026-12-23T07:00:00.000Z',
  allDay: false,
  tone: 'to_come',
  number: '1',
  name: 'A customer',
  place: 'A village',
  who: null,
  step: { key: 'survey', title: null },
  accountId: null,
  ...over,
});
const schedule = (entityId: number) => ({
  entityId,
  day: '2026-12-23',
  visits: MANY,
  clashing: 2,
  lanes: many((n) => ({
    person: { id: id(entityId * 1000 + 100 + n), name: `Engineer ${String(n)}` },
    visits: Array.from({ length: 5 }, (_, v) => ({
      id: id(entityId * 1000 + 200 + n * 5 + v),
      projectId: id(entityId * 1000 + 300 + n),
      startsAt: '2026-12-23T07:00:00.000Z',
      endsAt: '2026-12-23T08:00:00.000Z',
      state: 'confirmed',
      name: 'A customer',
      place: 'A village',
      step: { key: 'survey', title: null },
      clashes: n < 5,
      gone: null,
      clashesWith: [],
    })),
    away: [],
  })),
  moreLanes: 1,
});
const month = (entityId: number) => ({
  entityId,
  month: '2026-11',
  stock: { months: 2, oldest: '2026-10' },
  incentives: { confirmed: false },
  salarySheet: { madeAt: null },
});
vi.mock('../../../actions/home-work', () => ({
  homeGoodsOut: each(['store'], (entityId) => ({
    entityId,
    rows: many(dispatch(entityId)),
    count: MANY + 1,
  })),
  homeGoodsIn: each(['store', 'inventory'], (entityId) => ({
    entityId,
    count: MANY,
    late: 1,
    rows: many((n) => ({
      id: id(entityId * 1000 + n),
      poNo: 'PO-1',
      vendorName: 'A vendor',
      hubName: 'A hub',
      firstItem: 'A pump',
      moreItems: 0,
      expectedAt: '2026-12-23',
      daysLate: null,
    })),
    today: many((n) => mark(entityId, n, { allDay: true, endsAt: null, step: null })),
    more: 1,
  })),
  homeRunningLow: each(['store', 'inventory'], (entityId) => ({
    entityId,
    items: many((n) => ({
      entityId,
      itemId: id(entityId * 1000 + n),
      itemName: 'A pump',
      unit: 'nos',
      need: 'nothing_ordered',
      waiting: { orders: 0, qty: '0' },
      lowAt: [{ hubId: id(7), hubName: 'A hub', free: '1.000', reorderLevel: '5.000' }],
    })),
    nextCursor: 'more',
    count: MANY + 1,
    hiddenHubs: [{ entityId, hubId: id(8), hubName: 'Another hub' }],
  })),
  homeOpenCounts: each(['store'], (entityId) => ({
    entityId,
    rows: many((n) => ({
      id: id(entityId * 1000 + n),
      entityId,
      hubName: 'A hub',
      state: 'counting',
      startedAt: NOW,
      progress: { itemsInBins: 3, toCount: 1, recountOpen: 0 },
    })),
    count: MANY + 1,
  })),
  homeStore: each(['inventory'], (entityId) => ({
    entityId,
    toPick: many(dispatch(entityId)),
    figures: { entityId, toPick: MANY, noMovement: 3 },
    hiddenByCount: false,
  })),
  homeScheduleToday: each(['project'], schedule),
  homeScheduleTomorrow: each(['project'], schedule),
  homeStages: each(['project'], (entityId) => ({
    entityId,
    lanes: [
      { flow: 'surya_ghar', key: null, title: null, count: 2, late: 0 },
      { flow: 'surya_ghar', key: 'feasibility', title: null, count: 4, late: 0 },
    ],
  })),
  homeTeamToday: each(['project'], people),
  homeFieldDay: each(['field'], (entityId) => ({
    entityId,
    visits: {
      entityId,
      lane: { ...lane('visits', entityId), marks: [mark(entityId, 0)] },
      next: many((n) => mark(entityId, n + 1, { startsAt: '2026-12-24T05:00:00.000Z' })),
      moreNext: 1,
    },
    jobs: [],
  })),
  homeOwnWork: each(['field'], () => ({
    month: { totals: { daysPresent: 3, onLeave: 0, waitingReview: 0 }, days: [] },
    claims: { waiting: ['1.00'], toPay: '1.00', toPayCount: 1 },
  })),
  homeMoneyDay: each(['accounts'], (entityId) => ({
    entityId,
    work: {
      entityId,
      claimsToCheck: { count: 2, total: '2.00' },
      claimsToPay: { count: 2, total: '2.00' },
      receiptsUnmatched: { count: 2, total: '2.00' },
      reminders: { count: 1, from: NOW, to: NOW },
    },
    lastReadAt: NOW,
  })),
  homeWhoToAsk: each(['accounts'], (entityId) => ({
    entityId,
    customers: MANY,
    pastDue: '20.00',
    rows: many((n) => ({
      accountId: id(entityId * 1000 + n),
      name: 'A customer',
      order: null,
      orders: 2,
      oldestDueOn: '2026-11-01',
      daysLate: 52,
      lastReminderOn: null,
      owed: '10.00',
    })),
  })),
  homeDealersOver: each(['accounts'], (entityId) => ({
    entityId,
    count: MANY,
    rows: many((n) => ({ ...row(n, entityId), creditLimit: '5.00', overBy: '1.00' })),
  })),
  homeAccountsMonth: each(['accounts'], month),
  homeHrMonth: each(['hr'], month),
  homeLeaves: each(['hr'], (entityId) => ({
    waiting: {
      ...waiting('leave_to_decide', entityId),
      count: MANY,
      rows: many((n) => ({ ...row(n, entityId), from: '2026-12-28', to: '2026-12-29' })),
    },
    beside: [],
  })),
  homeStaffToday: each(['hr'], (entityId) => ({ people: people(entityId), roles: [] })),
}));
vi.mock('../../../actions/targets', () => ({
  myProgress: ok([]),
  teamProgress: ({ entityId, period }: { entityId: number; period: string }) =>
    ok([
      {
        entityId,
        teamId: id(entityId),
        teamName: 'A team',
        period,
        startsOn: '2026-12-01',
        endsOn: '2026-12-31',
        metric: 'calls',
        team: [],
        leaderboard: [
          {
            callerId: CALLER.id,
            callerName: CALLER.name,
            inTeam: true,
            joinedAt: null,
            leftAt: null,
            whyNoTarget: null,
            metrics: [],
          },
        ],
      },
    ])(),
}));
const group = {
  key: 'none',
  name: null,
  jobs: 1,
  costs: { material: '1.00' },
  totalCost: '1.00',
  budget: '1.00',
  budgetedMaterial: '1.00',
  variance: '0.00',
  revenue: '2.00',
  margin: '1.00',
  marginShareBp: 5000,
  noRevenueJobs: 0,
  creditedJobs: 0,
  budgetIncompleteJobs: 0,
};
const sum = <T extends object>(of: T) => ({
  companies: sectionEntities(held(), 'executive').map((entityId) => ({ entityId, ...of })),
  total: of,
});
vi.mock('../../../actions/home', () => ({
  homeCaller: each(['caller'], (entityId) => ({
    entityId,
    waiting: 3,
    due: 1,
    late: 1,
    callsToday: 2,
  })),
  homePipeline: (section: 'manager' | 'executive') =>
    each([section], (entityId) => ({
      entityId,
      pipelineId: id(5),
      pipelineName: 'Farmer Pumps',
      stages: [{ stageId: id(6), stageName: 'New', position: 1, leads: 4 }],
    }))(),
  homeBriefing: () =>
    Promise.resolve({
      ok: true,
      data: held().map(({ entityId }) => ({
        entityId,
        briefingDate: '2026-12-23',
        narrative: null,
        checks: [
          ...(['leads_unassigned', 'orders_credit_held', 'vouchers_waiting'] as const).map(
            (check) => ({
              check,
              entityId,
              count: 2,
              at: NOW,
              time: 'since',
              limitSet: true,
              pastLimit: null,
              received: null,
              floor: null,
            }),
          ),
        ],
      })),
    }),
  homeResponseTimes: ok([]),
  homeSlas: ok([]),
  homeSales: () =>
    ok(sum({ quotesSent: 1, quotesAccepted: 1, ordersConfirmed: 1, ordersValue: '10.00' }))(),
  homeSalesBySegment: ok({ companies: [], total: [] }),
  homeCash: () =>
    ok(sum({ outstanding: '1.00', beyond: '1.00', beyondDays: 90, receivedThisMonth: '1.00' }))(),
  homeAgents: ok(null),
  homeMargins: () =>
    ok({
      from: '2026-04-01',
      to: '2026-12-23',
      group: null,
      companies: sectionEntities(held(), 'executive').map((entityId) => ({
        entityId,
        entityIds: [entityId],
        from: '2026-04-01',
        to: '2026-12-23',
        by: 'segment',
        groups: [group],
        total: group,
      })),
    })(),
}));
vi.mock('../../../actions/inventory-reports', () => ({
  readInventoryHome: ({ entityId, figures }: { entityId: number; figures: string[] }) =>
    ok({
      entityId,
      figures: Object.fromEntries(figures.map((f) => [f, 1])),
      hiddenByCount: false,
    })(),
}));

// Read once the answers above are there to stand in for the actions.
const { default: HomePage } = await import('./page');
const { default: DispatchesPage } = await import('../inventory/dispatch/page');

/** Signs in a person of these roles, one a company, who views them all. */
function as(...roles: readonly (readonly [number, StaffRoleKey])[]) {
  const entities = roles.map(([entityId, roleKey]): Held => ({
    entityId,
    entityName: COMPANIES[entityId as typeof ONE],
    roleKey,
    grants: [...grantsForRole(roleKey)],
  }));
  world.held = entities;
  world.permissions = intersectGrants(entities.map((e) => ({ ...e, teamId: null })));
}

async function html(query: Record<string, string> = {}): Promise<string> {
  const page = await HomePage({ searchParams: Promise.resolve(query) });
  const english = { locale: 'en', messages: en, timeZone: 'Asia/Kolkata', children: page };
  const stream = await renderToReadableStream(createElement(NextIntlClientProvider, english));
  await stream.allReady;
  return new Response(stream).text();
}

const addresses = (page: string) => [
  ...new Set(
    [...page.matchAll(/href="([^"]+)"/g)].map((m) => (m[1] ?? '').replaceAll('&amp;', '&')),
  ),
];

/** The menu's screen an address belongs to: the one whose own address it begins with, the longest. */
function screenOf(path: string): string | undefined {
  return NAV_ITEMS.filter((item) => path === item.href || path.startsWith(`${item.href}/`)).sort(
    (a, b) => b.href.length - a.href.length,
  )[0]?.id;
}

/** How widely each role reads the records its Home names. */
const READS_AT = {
  tele_caller_cc: 'own',
  tele_caller_lc: 'own',
  sales_team_lead: 'team',
  general_manager: 'entity',
  executive: 'entity',
  store_manager: 'own',
  inventory_manager: 'entity',
  project_manager: 'entity',
  field_engineer: 'own',
  accounts: 'entity',
  hr_admin: 'entity',
} as const satisfies Record<(typeof ROLES)[number], Scope>;

/** The grant a record's own page reads by (`getCustomer`, `getQuote`, `getOrder`, `getProject`). */
const RECORD_KEY: Record<string, PermissionKey> = {
  customers: 'crm.account.read',
  quotes: 'crm.lead.read',
  orders: 'crm.account.read',
  projects: 'projects.read',
};

/**
 * Whether the page at an address answers this person, by what the page itself asks. A record of
 * another person's is read at the scope held in every company viewed: a customer the General
 * Manager of one company sees is "not found" to somebody who reads only their own in another.
 */
function answers(href: string): boolean {
  const { pathname, searchParams } = new URL(href, 'https://x.test');
  const permissions = world.permissions as PermissionGrant[];
  const screen = screenOf(pathname);
  if (screen === undefined) return false;
  if (screen === 'home') {
    const list = homeList(Object.fromEntries(searchParams), held());
    return list === undefined || list.entityIds.length > 0;
  }
  if (!visibleNav(permissions).some((item) => item.id === screen)) return false;
  // An old address of a report sends its reader on, so the report it leads to is the one asked for.
  const place = movedReportAddress(pathname)?.split('?')[0] ?? pathname;
  const report = (Object.keys(REPORT_PATHS) as LibraryReport[]).find(
    (key) => REPORT_PATHS[key] === place,
  );
  if (report !== undefined && !opensReport(permissions, report)) return false;
  const key = RECORD_KEY[screen];
  const record = /0000-7000-8000-0*(\d+)/.exec(pathname);
  if (key === undefined || record === null) return true;
  // The ids above carry their company: 3000 to 3999 and 4000 to 4999.
  const of = held().find((e) => e.entityId === Math.floor(Number(record[1]) / 1000));
  return of !== undefined && hasGrant(permissions, key, READS_AT[of.roleKey]);
}

const PAIRS = ROLES.flatMap((one) =>
  ROLES.filter((two) => two !== one).map((two) => [one, two] as const),
);
const SENTENCE = en.home.day.oneAtATime;

beforeEach(() => {
  world.count = 2;
  dispatches.listDispatchWork.mockClear();
});

describe('every address on Home answers a page', () => {
  it('has every pair of the eleven roles', () => {
    expect(PAIRS).toHaveLength(110);
  });

  it.each(PAIRS)('%s in one company and %s in the other', async (one, two) => {
    as([ONE, one], [TWO, two]);
    const sections = homeSections([one, two]);
    const steers = sections.some((s) => s === 'manager' || s === 'executive');
    const pages: Record<string, string> = {};
    for (const count of [1, 2]) {
      world.count = count;
      // The other views are the General Manager's and the Executive's; for anybody else both are the day.
      for (const view of steers ? ['day', 'figures', 'inventory'] : ['day']) {
        pages[`${view} of ${String(count)}`] = await html({ view });
      }
    }
    world.count = 2;
    for (const section of sections) {
      for (const kind of [...KINDS_OF_SECTION[section], ...(FIGURE_KINDS[section] ?? [])]) {
        pages[`list ${kind}`] = await html({ list: kind });
      }
    }
    const dead = Object.entries(pages).flatMap(([name, page]) =>
      addresses(page)
        .filter((href) => !answers(href))
        .map((href) => `${name}: ${href}`),
    );
    expect(dead).toEqual([]);
    // The walk had something to walk over, and no part of the page failed for want of a right.
    expect(addresses(pages['day of 2'] ?? '').length).toBeGreaterThan(3);
    for (const page of Object.values(pages)) expect(page).not.toMatch(/We couldn(’|&#x27;)t load/);
    // Two different roles always lose some screens while both companies are viewed.
    expect(pages['day of 2']).toContain(SENTENCE);
  });

  it.each(ROLES)('%s in both companies, who loses no screen and is told nothing', async (role) => {
    as([ONE, role], [TWO, role]);
    const page = await html();
    expect(addresses(page).filter((href) => !answers(href))).toEqual([]);
    expect(page).not.toContain(SENTENCE);
  });

  it.each(ROLES)('%s in one company, with every way open', async (role) => {
    as([ONE, role]);
    const page = await html();
    expect(addresses(page).filter((href) => !answers(href))).toEqual([]);
    expect(addresses(page).filter((href) => !href.startsWith('/home')).length).toBeGreaterThan(3);
    expect(page).not.toContain(SENTENCE);
  });

  it('knows an address that does not answer', () => {
    as([ONE, 'general_manager'], [TWO, 'tele_caller_cc']);
    expect(answers('/projects/3/x')).toBe(false);
    expect(answers('/reports')).toBe(false);
    expect(answers('/home?list=customers_past_due')).toBe(false);
    expect(answers('/leads')).toBe(true);
    expect(answers(`/customers/${id(ONE * 1000)}`)).toBe(false);
    expect(answers(`/customers/${id(TWO * 1000)}`)).toBe(true);
    expect(answers('/nowhere')).toBe(false);
  });
});

describe('a person of two roles', () => {
  it('has no heading over a role whose part has nothing to say', async () => {
    as([ONE, 'project_manager'], [TWO, 'field_engineer']);
    const page = await html();
    for (const role of ['project', 'field'] as const) {
      // Alone in its block, without a part beside it, the heading goes with the block.
      const [, block] =
        new RegExp(`<div class="([^"]*)"><h2 class="text-h2">${en.home.roles[role]}</h2>`).exec(
          page,
        ) ?? [];
      expect(block, role).toContain('has-[&gt;h2:only-child]:hidden');
    }
  });
});

describe('who left, on Home', () => {
  it('is named to an Executive of every company viewed, with a way to each', async () => {
    as([ONE, 'executive']);
    const page = await html();
    expect(page).toContain('Somebody who left 1');
    expect(addresses(page)).toContain(`/hr/people/${id(ONE * 1000 + 63)}`);
  });

  it('is named to nobody who manages people in one company alone, nor to a General Manager', async () => {
    as([ONE, 'executive'], [TWO, 'tele_caller_cc']);
    expect(await html()).not.toContain('Somebody who left');
    as([ONE, 'general_manager']);
    expect(await html()).not.toContain('Closed at night');
  });

  it('is told to HR on a day of their own', async () => {
    as([ONE, 'hr_admin']);
    const page = await html();
    expect(page).toContain('Closed at night');
    expect(page).not.toContain('Somebody who left');
  });
});

describe('what Home opens', () => {
  const reach = () =>
    homeReach(
      held(),
      held().map((e) => e.entityId),
      id(1),
      world.permissions as PermissionGrant[],
    );

  it('a screen of one company’s records only where every company viewed opens it', () => {
    as([ONE, 'general_manager'], [TWO, 'tele_caller_cc']);
    expect(reach().opens(ONE, 'projects')).toBe(false);
    expect(reach().answers('projects')).toBe(false);
    // The caller's own customers open; the General Manager's are others' too.
    expect(reach().opens(ONE, 'customers')).toBe(false);
    expect(reach().opens(TWO, 'customers')).toBe(true);
    as([ONE, 'general_manager']);
    expect(reach().opens(ONE, 'projects')).toBe(true);
    expect(reach().oneAtATime).toBe(false);
  });
});

describe('and n more of the goods to leave', () => {
  // Dispatch's own address of today, which no longer leads on to another.
  const READY = `/inventory/dispatch?company=${String(ONE)}&view=to_do&kind=ready`;

  it.each(['general_manager', 'executive'] as const)(
    'opens for a %s the list of what is marked ready in that company',
    async (role) => {
      as([ONE, role]);
      expect(addresses(await html())).toContain(READY);

      // The list is read as its own address of today says.
      let address = READY;
      for (let hops = 0; hops < 2; hops += 1) {
        const { searchParams } = new URL(address, 'https://x.test');
        const query = Promise.resolve(Object.fromEntries(searchParams));
        try {
          await DispatchesPage({ searchParams: query });
          break;
        } catch (e) {
          if (!(e instanceof Sent)) throw e;
          address = e.to;
        }
      }
      expect(dispatches.listDispatchWork).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ entityId: ONE, view: 'to_do', kind: 'ready' }),
      );
    },
  );

  it('has no link where two companies have goods to leave', async () => {
    as([ONE, 'executive'], [TWO, 'executive']);
    expect(addresses(await html()).filter((href) => href.includes('kind=ready'))).toEqual([]);
  });
});

describe('and n more of the callbacks', () => {
  /** The words with their link, if they have one: the lane holds four more a company. */
  const more = async () => {
    const page = await html();
    return [...page.matchAll(/(<a [^>]*href="([^"]+)"[^>]*>)?and \d+ more/g)].map((m) => m[2]);
  };

  it('have no link for a caller, whose queue holds only what is due now', async () => {
    as([ONE, 'tele_caller_cc']);
    const links = await more();
    expect(links.length).toBeGreaterThan(0);
    expect(links.every((href) => href === undefined)).toBe(true);
  });

  it('lead a converter to Converting', async () => {
    as([ONE, 'tele_caller_lc']);
    expect(await more()).toContain('/converting');
    expect(await more()).not.toContain('/calling');
  });

  it('have none for a team lead’s callers either', async () => {
    as([ONE, 'sales_team_lead']);
    const links = await more();
    expect(links.filter((href) => href?.startsWith('/calling?'))).toEqual([]);
  });
});
