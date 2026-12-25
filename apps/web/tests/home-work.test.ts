import { closeAuthDb } from '@shakti/db/auth';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  closeDb,
  homeDayClock,
  removeHomeDay,
  removeHomeWork,
  seedHomeDay,
  seedHomeWork,
  type HomeDayData,
  type HomeWorkData,
} from '@shakti/db/testing';
import type { Principal, StaffRoleKey } from '@shakti/contracts';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// The homes of the work as their pages read them (docs/runs/phase7/vs-home-work.md): the actions
// with a real database and a stand-in for the session. Each part answers for its own role, in the
// companies where the person holds it, and each line counts what its list shows.

const E = 3;
const OTHER = 2;
const NOW = homeDayClock();

const session = vi.hoisted(() => ({
  by: new Map<number, unknown>(),
  now: undefined as Date | undefined,
}));

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));
vi.mock('../src/test-clock', async (original) => ({
  ...(await original<object>()),
  testClockFrom: () => session.now,
}));
vi.mock('../src/auth/current-principal', () => {
  const people = () => [...(session.by as Map<number, Principal>).entries()];
  const whole = () => {
    const [first] = people();
    return first === undefined ? undefined : { ...first[1], entityIds: people().map(([id]) => id) };
  };
  return {
    currentPrincipal: () => Promise.resolve(whole()),
    currentPrincipalQuietly: () => Promise.resolve(whole()),
    currentPrincipalIn: (id: number) => Promise.resolve(session.by.get(id)),
    currentSession: () =>
      Promise.resolve({
        access: {
          entities: people().map(([entityId, p]) => ({
            entityId,
            entityName: `Company ${String(entityId)}`,
            roleKey: p.roleKey,
            grants: p.permissions,
          })),
        },
      }),
  };
});

const work = await import('../src/actions/home-work');
const { homeDayLanes, homePastDues, homeWaiting, homeWaitingList } =
  await import('../src/actions/home-day');
const { homeList, homeListHref, waitingLines } = await import('../src/screens/home-waiting');

let d: HomeDayData;
let twin: HomeDayData;
let w: HomeWorkData;
let other: HomeWorkData;

beforeAll(async () => {
  session.now = NOW;
  const shared = '01990000-0000-7000-8000-0000000ab002';
  d = await seedHomeDay(E, NOW, { id: shared, role: 'store_manager' });
  twin = await seedHomeDay(OTHER, NOW, { id: shared, role: 'project_manager' });
  w = await seedHomeWork(d);
  other = await seedHomeWork(twin);
});

afterAll(async () => {
  await removeHomeWork(w, d);
  await removeHomeWork(other, twin);
  await removeHomeDay(d);
  await removeHomeDay(twin);
  await Promise.all([closeDb(), closeAuthDb(), closeOutboxDb()]);
});

function as(...roles: readonly [number, Principal][]): void {
  session.by = new Map(roles);
}

async function data<T>(answer: Promise<{ ok: true; data: T } | { ok: false; error: string }>) {
  const result = await answer;
  if (!result.ok) throw new Error(`failed: ${result.error}`);
  return result.data;
}

const rolesNow = () =>
  [...session.by.entries()].map(([entityId, p]) => ({
    entityId,
    roleKey: (p as Principal).roleKey as StaffRoleKey,
  }));

/** How many records the page at an address lists, in the companies the page itself asks. */
async function listed(href: string): Promise<{ companies: number[]; count: number }> {
  const list = homeList(
    Object.fromEntries(new URL(href, 'https://x.test').searchParams),
    rolesNow(),
  );
  if (list === undefined) throw new Error(`no list at ${href}`);
  let count = 0;
  for (const entityId of list.entityIds) {
    let cursor: string | undefined;
    do {
      const page = await data(
        homeWaitingList({
          kind: list.kind,
          entityId,
          ...(cursor === undefined ? {} : { cursor }),
        }),
      );
      count += page.rows.length;
      cursor = page.next ?? undefined;
    } while (cursor !== undefined);
  }
  return { companies: list.entityIds, count };
}

const ROLES = [
  'store_manager',
  'inventory_manager',
  'project_manager',
  'field_engineer',
  'accounts',
  'hr_admin',
] as const satisfies readonly StaffRoleKey[];
type Role = (typeof ROLES)[number];

/** Every part beside the lines, with the roles whose home has it. */
const PARTS: Record<string, { run: () => Promise<{ ok: boolean }>; roles: readonly Role[] }> = {
  homeGoodsOut: { run: work.homeGoodsOut, roles: ['store_manager'] },
  homeGoodsIn: { run: work.homeGoodsIn, roles: ['store_manager', 'inventory_manager'] },
  homeRunningLow: { run: work.homeRunningLow, roles: ['store_manager', 'inventory_manager'] },
  homeOpenCounts: { run: work.homeOpenCounts, roles: ['store_manager'] },
  homeStore: { run: work.homeStore, roles: ['inventory_manager'] },
  homeScheduleToday: { run: work.homeScheduleToday, roles: ['project_manager'] },
  homeScheduleTomorrow: { run: work.homeScheduleTomorrow, roles: ['project_manager'] },
  homeStages: { run: work.homeStages, roles: ['project_manager'] },
  homeTeamToday: { run: work.homeTeamToday, roles: ['project_manager'] },
  homeFieldDay: { run: work.homeFieldDay, roles: ['field_engineer'] },
  homeOwnWork: { run: work.homeOwnWork, roles: ['field_engineer'] },
  homeMoneyDay: { run: work.homeMoneyDay, roles: ['accounts'] },
  homeWhoToAsk: { run: work.homeWhoToAsk, roles: ['accounts'] },
  homeDealersOver: { run: work.homeDealersOver, roles: ['accounts'] },
  homeAccountsMonth: { run: work.homeAccountsMonth, roles: ['accounts'] },
  homeHrMonth: { run: work.homeHrMonth, roles: ['hr_admin'] },
  homeLeaves: { run: work.homeLeaves, roles: ['hr_admin'] },
  homeStaffToday: { run: work.homeStaffToday, roles: ['hr_admin'] },
};

describe('each part answers for the role whose home has it', () => {
  for (const [name, { run, roles }] of Object.entries(PARTS)) {
    it(name, async () => {
      for (const role of [...ROLES, 'tele_caller_cc', 'general_manager'] as const) {
        as([E, d.people[role]]);
        const answer = await data(run() as Promise<{ ok: true; data: unknown[] }>);
        expect(answer, role).toHaveLength((roles as readonly string[]).includes(role) ? 1 : 0);
      }
    });
  }

  it('money past its date is read for the Executive and for Accounts, and for no other word', async () => {
    as([E, d.people.accounts]);
    expect(await data(homePastDues('accounts'))).toHaveLength(1);
    expect(await data(homePastDues('executive'))).toHaveLength(0);
    expect(await homePastDues('manager')).toMatchObject({ ok: false });
  });
});

describe('every line counts what its list shows', () => {
  it.each(ROLES)('%s', async (role) => {
    as([E, d.people[role]]);
    const lines = waitingLines(await data(homeWaiting()));
    if (role !== 'field_engineer') expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      const list = await listed(homeListHref(line.kind));
      expect(list, line.kind).toEqual({ companies: [E], count: line.count });
    }
  });

  it('the figures of Accounts and of HR', async () => {
    as([E, d.people.accounts]);
    const owing = await data(work.homeWhoToAsk());
    expect((await listed(homeListHref('customers_past_due', { figureOf: 'accounts' }))).count).toBe(
      owing[0]?.customers,
    );
    const over = await data(work.homeDealersOver());
    expect((await listed(homeListHref('dealers_over_limit', { figureOf: 'accounts' }))).count).toBe(
      over[0]?.count,
    );
    as([E, d.people.hr_admin]);
    const staff = await data(work.homeStaffToday());
    expect((await listed(homeListHref('people_not_in', { figureOf: 'hr' }))).count).toBe(
      staff[0]?.people.notIn.count,
    );
  });
});

describe('a person of two roles in two companies', () => {
  it('a store here and the projects there: each part in its own company', async () => {
    as([E, d.people.store_manager], [OTHER, twin.people.project_manager]);
    const goods = await data(work.homeGoodsOut());
    expect(goods.map((g) => g.entityId)).toEqual([E]);
    const visits = await data(work.homeScheduleToday());
    expect(visits.map((v) => v.entityId)).toEqual([OTHER]);
    for (const line of waitingLines(await data(homeWaiting()))) {
      expect(await listed(homeListHref(line.kind)), line.kind).toEqual({
        companies: line.asked,
        count: line.count,
      });
    }
  });
});

describe('what each home holds', () => {
  it('the store has its goods on the day line, and no value, rate or cost anywhere', async () => {
    as([E, d.people.store_manager]);
    const { lanes } = await data(homeDayLanes());
    expect(lanes.map((l) => l.lane)).toEqual(['callbacks', 'left', 'to_leave']);
    const all = JSON.stringify([
      await data(work.homeGoodsOut()),
      await data(work.homeGoodsIn()),
      await data(work.homeRunningLow()),
      await data(work.homeOpenCounts()),
    ]);
    expect(all).not.toMatch(/"(?:rate|cost|value|amount|consignment)[^"]*":/i);
  });

  it('who counts is told how far the count is, and never what the records expect', async () => {
    as([E, d.people.store_manager]);
    const [counts] = await data(work.homeOpenCounts());
    const row = counts?.rows.find((r) => r.id === w.counts.counting);
    expect(row?.progress).toMatchObject({ itemsInBins: 3, toCount: 2 });
    expect(JSON.stringify(counts)).not.toMatch(/expected|variance/i);
  });

  it('the engineer has the job of the hour with what it needs', async () => {
    as([E, d.people.field_engineer]);
    const [day] = await data(work.homeFieldDay());
    const ids = day?.visits.lane.marks.map((m) => m.opens) ?? [];
    expect(day?.jobs).toHaveLength(1);
    expect(ids).toContain(day?.jobs[0]?.projectId);
  });

  it('the engineer whose job runs over keeps it, with what it needs', async () => {
    as([E, d.people.field_engineer]);
    // Every visit of the day is over by then, and nobody has marked the last one done.
    session.now = new Date(NOW.getTime() + 8 * 3_600_000);
    try {
      const [day] = await data(work.homeFieldDay());
      const last = day?.visits.lane.marks.at(-1);
      expect(last?.tone).toBe('late');
      expect(day?.jobs.map((j) => j.projectId)).toEqual([last?.opens]);
    } finally {
      session.now = NOW;
    }
  });

  it('a part cut short knows how many there are: the lists it opens', async () => {
    as([E, d.people.store_manager]);
    const [goods] = await data(work.homeGoodsOut());
    const [day] = (await data(homeDayLanes())).lanes.filter((l) => l.lane === 'to_leave');
    expect(goods?.count).toBe((day?.marks.length ?? 0) + (day?.more ?? 0));
    expect(goods?.count).toBeGreaterThan(goods?.rows.length ?? Infinity);
    const [counts] = await data(work.homeOpenCounts());
    expect(counts?.count).toBeGreaterThanOrEqual(counts?.rows.length ?? Infinity);
    const [low] = await data(work.homeRunningLow());
    expect(low?.count).toBeGreaterThanOrEqual(low?.items.length ?? Infinity);
    // The hub whose stock its counter may not see is named, not passed over.
    expect(low?.hiddenHubs.map((h) => h.hubId)).toEqual(
      expect.arrayContaining([d.hub, d.otherHub]),
    );
  });

  it('Accounts has the sums of its own lines', async () => {
    as([E, d.people.accounts]);
    const [money] = await data(work.homeMoneyDay());
    const lines = waitingLines(await data(homeWaiting()));
    const count = (kind: string) => lines.find((l) => l.kind === kind)?.count ?? 0;
    expect(money?.work.claimsToPay.count).toBe(count('claims_to_pay'));
    expect(money?.work.claimsToCheck.count).toBe(count('claims_to_check'));
    expect(money?.work.reminders.count).toBeGreaterThan(0);
  });

  it('HR has each leave with what decides it, and never why somebody is away', async () => {
    as([E, d.people.hr_admin]);
    const [leaves] = await data(work.homeLeaves());
    expect(leaves?.waiting.count).toBeGreaterThan(0);
    expect(leaves?.beside.length).toBe(leaves?.waiting.rows.length);
    expect(JSON.stringify(leaves)).not.toMatch(/leaveType|note|reason":"/i);
  });
});
