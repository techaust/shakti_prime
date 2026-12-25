import { closeAuthDb } from '@shakti/db/auth';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  clearTeamChanges,
  closeDb,
  homeDayClock,
  removeHomeDay,
  roleId,
  seedHomeDay,
  type HomeDayData,
} from '@shakti/db/testing';
import { newId, type HomeWaitingKind, type Principal, type StaffRoleKey } from '@shakti/contracts';
import {
  executeQuery,
  getLeaveScreen,
  HOME_WAITING_READS,
  homeCaller,
  intersectGrants,
  listCallQueue,
  listExpenseClaims,
  listPurchaseWork,
  listTeamQueues,
} from '@shakti/domain';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Home's day as its page reads it (docs/runs/phase7/vs-home.md): the actions with a real database
// and a stand-in for the session. What a line counts is what its list shows, by role, by company
// and for a person of several companies; a part that fails says so and leaves the others.

const E = 3;
const OTHER = 2;
const NOW = homeDayClock();

const session = vi.hoisted(() => ({
  /** The person as they act in each company they hold a role in. */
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

const {
  homeDayLanes,
  homeOrdersMonth,
  homePastDues,
  homePeopleToday,
  homeProjectsLate,
  homeWaiting,
  homeWaitingList,
} = await import('../src/actions/home-day');
const { listOrderView } = await import('../src/actions/orders');
const { listChats } = await import('../src/actions/messaging');
const { homeSections } = await import('../src/screens/home');
const {
  homeList,
  homeListHref,
  KINDS_OF_SECTION,
  lateCallsHref,
  LINE_ONLY_KINDS,
  lineHref,
  waitingLines,
} = await import('../src/screens/home-waiting');
const { homeReach } = await import('../src/screens/menu-access');
const { addPastDue, addPeople } = await import('../src/screens/home-day');

let d: HomeDayData;
let twin: HomeDayData;
let limits: { id: string; minutes: number | null }[] = [];

beforeAll(async () => {
  session.now = NOW;
  limits = await asMigrator(
    (m) => m<{ id: string; minutes: number | null }[]>`
      select id, first_contact_sla_minutes as minutes from pipelines`,
  );
  await asMigrator(
    (m) => m`update pipelines set first_contact_sla_minutes = 60 where key = 'farmer_pumps'`,
  );
  const shared = '01990000-0000-7000-8000-0000000ab001';
  d = await seedHomeDay(E, NOW, { id: shared, role: 'executive' });
  twin = await seedHomeDay(OTHER, NOW, { id: shared, role: 'tele_caller_cc' });
});

afterAll(async () => {
  await removeHomeDay(d);
  await removeHomeDay(twin);
  await asMigrator(async (m) => {
    for (const p of limits) {
      await m`update pipelines set first_contact_sla_minutes = ${p.minutes} where id = ${p.id}`;
    }
  });
  await Promise.all([closeDb(), closeAuthDb(), closeOutboxDb()]);
});

/** Signs in a person: who they are in each company. */
function as(...roles: readonly [number, Principal][]): void {
  session.by = new Map(roles);
}

async function data<T>(answer: Promise<{ ok: true; data: T } | { ok: false; error: string }>) {
  const result = await answer;
  if (!result.ok) throw new Error(`failed: ${result.error}`);
  return result.data;
}

/** Every record of a kind's list in a company, page after page. */
async function wholeList(kind: HomeWaitingKind, entityId: number, personId?: string) {
  const ids: string[] = [];
  let cursor: string | undefined;
  let count = 0;
  do {
    const page = await data(
      homeWaitingList({
        kind,
        entityId,
        ...(cursor === undefined ? {} : { cursor }),
        ...(personId === undefined ? {} : { personId }),
      }),
    );
    ids.push(...page.rows.map((r) => r.id));
    count = page.count;
    cursor = page.next ?? undefined;
  } while (cursor !== undefined);
  return { ids, count };
}

const DAY_ROLES = [
  'tele_caller_cc',
  'tele_caller_lc',
  'sales_team_lead',
  'general_manager',
  'executive',
] as const satisfies readonly StaffRoleKey[];

/** The person's companies with the role held in each, as the page knows them. */
const rolesNow = () =>
  [...session.by.entries()].map(([entityId, p]) => ({
    entityId,
    roleKey: (p as Principal).roleKey as StaffRoleKey,
  }));

/** What the page at an address shows, in the companies the page itself chooses to ask. */
async function listAt(href: string) {
  const asked = homeList(
    Object.fromEntries(new URL(href, 'https://x.test').searchParams),
    rolesNow(),
  );
  if (asked === undefined) throw new Error(`no list at ${href}`);
  const parts = await Promise.all(
    asked.entityIds.map(async (entityId) => ({
      entityId,
      ...(await wholeList(asked.kind, entityId, asked.personId)),
    })),
  );
  return { companies: asked.entityIds, parts, ids: parts.flatMap((p) => p.ids) };
}

/** Signs the person in and proves of every line that its list holds as many as it counts. */
async function everyLineIsItsList() {
  const parts = await data(homeWaiting());
  const lines = waitingLines(parts);
  for (const line of lines) {
    const list = await listAt(homeListHref(line.kind));
    // Another company of theirs, where their grants may show the kind too, has no part in it.
    expect([...list.companies].sort(), line.kind).toEqual([...line.asked].sort());
    for (const { entityId, ids, count } of list.parts) {
      expect(ids.length, `${line.kind} in ${String(entityId)}`).toBe(count);
      expect(new Set(ids).size).toBe(ids.length);
      const own = parts.find((p) => p.kind === line.kind && p.entityId === entityId);
      expect(count).toBe(own?.count);
      expect(own?.rows.map((r) => r.id)).toEqual(ids.slice(0, 3));
    }
    // A price list of the group stands in each company and counts once.
    expect(new Set(list.ids).size, line.kind).toBe(line.count);
  }
  return { parts, lines };
}

describe('every line counts what its list shows', () => {
  it.each(DAY_ROLES)('%s', async (role) => {
    as([E, d.people[role]]);
    const { parts, lines } = await everyLineIsItsList();
    const [section] = homeSections([role]);
    if (section === undefined) throw new Error('no section');
    const asked = [...KINDS_OF_SECTION[section], ...(LINE_ONLY_KINDS[section] ?? [])];
    // The role's own grants answer every kind its home names, and no other is read.
    expect(parts.map((p) => p.kind).sort()).toEqual([...asked].sort());
    expect(parts.every((p) => p.entityId === E)).toBe(true);
    expect(lines.length).toBeGreaterThan(0);
  });

  it('adds up two companies of one role', async () => {
    as([E, d.people.executive], [OTHER, twin.people.executive]);
    const { lines } = await everyLineIsItsList();
    const held = lines.find((l) => l.kind === 'orders_held');
    expect(held?.asked.sort()).toEqual([OTHER, E]);
    expect(held?.count).toBeGreaterThanOrEqual(4);
  });

  it('reads each company by the role held there: an Executive in one, a caller in the other', async () => {
    as([E, d.both], [OTHER, twin.both]);
    const { parts, lines } = await everyLineIsItsList();
    const companies = (kind: HomeWaitingKind) =>
      parts.filter((p) => p.kind === kind).map((p) => p.entityId);
    expect(companies('orders_held')).toEqual([E]);
    expect(companies('callbacks_late')).toEqual([OTHER]);
    // The line's own list, never the orders page that would hold both companies.
    const company = { entityName: 'A company', teamId: null };
    const entities = [
      { ...company, entityId: E, roleKey: 'executive', grants: d.both.permissions },
      { ...company, entityId: OTHER, roleKey: 'tele_caller_cc', grants: twin.both.permissions },
    ] as const;
    const reach = homeReach(entities, [OTHER, E], d.both.id, intersectGrants(entities));
    const line = lines.find((l) => l.kind === 'orders_held');
    if (line === undefined) throw new Error('no line');
    expect(lineHref(line, reach, NOW)).toBe('/home?list=orders_held');
  });
});

describe('a person of two roles in two companies', () => {
  const inOther = (role: 'executive' | 'general_manager' | 'sales_team_lead', id: string) => ({
    ...twin.people[role],
    id,
  });

  it('an Executive here and a General Manager there: each line and each figure its own companies', async () => {
    const me = d.people.executive;
    as([E, me], [OTHER, inOther('general_manager', me.id)]);
    const { lines } = await everyLineIsItsList();
    const asked = (kind: HomeWaitingKind) => lines.find((l) => l.kind === kind)?.asked;
    expect(asked('projects_late')).toEqual([OTHER]);
    expect(asked('leads_without_owner')).toEqual([OTHER]);
    // The figures of the Executive are those of the first company, and so are their lists.
    const late = await data(homeProjectsLate());
    const behind = await listAt(homeListHref('projects_late', { figureOf: 'executive' }));
    expect(behind.companies).toEqual([E]);
    expect(behind.ids).toHaveLength(late.reduce((n, l) => n + l.count, 0));
    expect(behind.ids).toContain(d.projects.late);
    expect(behind.ids).not.toContain(twin.projects.late);
    const owing = await listAt(homeListHref('customers_past_due'));
    expect(owing.companies).toEqual([E]);
    expect(owing.ids).toHaveLength(
      addPastDue(await data(homePastDues('executive')))?.customers ?? -1,
    );
    // Those of the General Manager are the second's.
    const notIn = await listAt(homeListHref('people_not_in'));
    expect(notIn.companies).toEqual([OTHER]);
    expect(notIn.ids).toHaveLength(addPeople(await data(homePeopleToday())).notIn);
  });

  it('a team lead here and a General Manager there: whose late calls, by person', async () => {
    const me = d.people.sales_team_lead;
    as([E, me], [OTHER, inOther('general_manager', me.id)]);
    const { lines } = await everyLineIsItsList();
    const team = lines.find((l) => l.kind === 'team_calls_late');
    expect(team?.asked).toEqual([E]);
    expect(lines.find((l) => l.kind === 'first_calls_late')?.asked).toEqual([OTHER]);
    expect(team?.people.reduce((n, p) => n + p.count, 0)).toBe(team?.count);
    for (const p of team?.people ?? []) {
      const own = await listAt(lateCallsHref(p, [], { opens: () => true }).href);
      expect(own.ids).toHaveLength(p.count);
    }
  });

  it('asks nobody for a list no role of theirs has', async () => {
    as([E, d.people.tele_caller_cc]);
    expect((await listAt('/home?list=orders_held')).companies).toEqual([]);
  });
});

describe('an area’s own list shows the same number', () => {
  const lineOf = async (kind: HomeWaitingKind) =>
    waitingLines(await data(homeWaiting())).find((l) => l.kind === kind);

  it('held orders, for one company and for two', async () => {
    const one: [number, Principal] = [E, d.people.executive];
    const two: [number, Principal] = [OTHER, { ...d.people.executive, entityIds: [OTHER] }];
    for (const people of [[one], [one, two]]) {
      as(...people);
      const held = await lineOf('orders_held');
      const orders = await data(listOrderView({ view: 'all', heldForCredit: true, limit: 100 }));
      expect(orders.nextCursor).toBeNull();
      expect(held?.count).toBeGreaterThan(0);
      expect(orders.items.length).toBe(held?.count);
    }
  });

  it('waiting chats, for one company and for one caller of two', async () => {
    const caller = d.people.tele_caller_cc;
    const own = twin.people.tele_caller_cc;
    // The other company's leads of its caller, handed for the test to the caller of this one.
    const hand = (from: Principal, to: Principal) =>
      asMigrator(
        (m) => m`update opportunities set owner_id = ${to.id}
                  where entity_id = ${OTHER} and owner_id = ${from.id}`,
      );
    as([E, caller]);
    expect((await data(listChats({ view: 'waiting' }))).items).toHaveLength(1);
    expect((await lineOf('chats_waiting'))?.count).toBe(1);
    await hand(own, caller);
    try {
      as([E, caller], [OTHER, { ...own, id: caller.id }]);
      expect((await lineOf('chats_waiting'))?.count).toBe(2);
      expect((await data(listChats({ view: 'waiting' }))).items).toHaveLength(2);
    } finally {
      await hand(caller, own);
    }
  });
});

describe('a figure shows the number its list holds', () => {
  /** An area's own read as its page runs it, at the fixture's hour. */
  const inCompany = <T>(
    person: Principal,
    entityId: number,
    read: Parameters<typeof executeQuery<T>>[2],
  ) => executeQuery(person, { entityIds: [entityId], requestId: 'home-day-lists' }, read);

  it('money past its date and late projects, for one company, for two and for each', async () => {
    const one: [number, Principal] = [E, d.people.executive];
    const two: [number, Principal] = [OTHER, twin.people.executive];
    for (const people of [[one], [one, two]]) {
      as(...people);
      const dues = await data(homePastDues('executive'));
      const late = await data(homeProjectsLate());
      expect(dues.map((p) => p.entityId).sort()).toEqual(people.map(([id]) => id).sort());
      let customers = 0;
      for (const [entityId] of people) {
        // The two customers of the fixture and whoever else owes there: the list has them all.
        const owing = await wholeList('customers_past_due', entityId);
        const due = dues.find((p) => p.entityId === entityId);
        expect(due?.count).toBe(owing.ids.length);
        expect(owing.ids).toEqual(
          expect.arrayContaining(
            entityId === E
              ? [d.accounts.farmer, d.accounts.dealer]
              : [twin.accounts.farmer, twin.accounts.dealer],
          ),
        );
        customers += owing.ids.length;
        const projects = await wholeList('projects_late', entityId);
        expect(late.find((p) => p.entityId === entityId)?.count).toBe(projects.ids.length);
        expect(projects.ids).toContain(entityId === E ? d.projects.late : twin.projects.late);
      }
      expect(addPastDue(dues)?.customers).toBe(customers);
    }
  });

  it('the people not in yet, by name, for one company and for two', async () => {
    const one: [number, Principal] = [E, d.people.general_manager];
    const two: [number, Principal] = [OTHER, twin.people.general_manager];
    for (const people of [[one], [one, two]]) {
      as(...people);
      const figures = addPeople(await data(homePeopleToday()));
      const listed = await Promise.all(people.map(([id]) => wholeList('people_not_in', id)));
      const names = listed.flatMap((l) => l.ids);
      expect(figures.notIn).toBe(names.length);
      expect(names).toEqual(expect.arrayContaining([d.employees.notIn, d.employees.askedForLeave]));
      expect(names).not.toContain(d.employees.onLeave);
    }
  });

  it('the calls of a caller’s title are the queue Calling opens', async () => {
    const me = d.people.tele_caller_cc;
    const queue = await inCompany(me, E, (c) => listCallQueue(c, { limit: 50 }, NOW));
    const [counts] = await inCompany(me, E, (c) => homeCaller(c, NOW));
    expect(queue.nextCursor).toBeNull();
    expect(queue.items.length).toBeGreaterThan(1);
    expect(counts?.waiting).toBe(queue.items.length);
  });

  it('the late calls of a team lead are those of the queue each line opens', async () => {
    const lead = d.people.sales_team_lead;
    const callerId = d.people.tele_caller_cc.id;
    // A team is read from its people's accounts, which the fixture's principals do not have.
    await asMigrator(async (m) => {
      await m`insert into users (id, name, email, status, two_factor_enabled)
              values (${callerId}, 'home day caller', ${`${callerId}@shakti.test`}, 'active', false)`;
      await m`insert into user_entity_roles (id, user_id, entity_id, role_id, team_id)
              values (${newId()}, ${callerId}, ${E}, ${roleId('tele_caller_cc')}, ${d.team})`;
    });
    try {
      const queues = await inCompany(lead, E, (c) => listTeamQueues(c, {}, NOW));
      expect(queues.map((q) => q.callerId)).toEqual([callerId]);
      const queue = await inCompany(lead, E, (c) =>
        listCallQueue(c, { callerId, entityId: E, limit: 50 }, NOW),
      );
      expect(queue.nextCursor).toBeNull();
      const [own] = queues;
      expect(own?.waiting).toBe(queue.items.length);
      // Callbacks past their time stand first in the queue, with the hour they were due.
      expect(own?.due).toBeGreaterThan(0);
      expect(own?.due).toBe(queue.items.filter((i) => i.dueAt !== null).length);
      expect(own?.late).toBe(queue.items.filter((i) => i.reason === 'first_call_late').length);
    } finally {
      await asMigrator(async (m) => {
        await m`delete from user_entity_roles where user_id = ${callerId}`;
        await m.begin((tx) => clearTeamChanges(tx, tx`user_id = ${callerId}`));
        await m`delete from users where id = ${callerId}`;
      });
    }
  });

  it('purchase orders late and to approve are the rows of Buying’s list', async () => {
    const lineOf = async (kind: HomeWaitingKind) =>
      waitingLines(await data(homeWaiting())).find((l) => l.kind === kind);
    const rowsOf = async (person: Principal, only: 'late' | 'approve') => {
      const page = await inCompany(person, E, (c) =>
        listPurchaseWork(c, { entityId: E, view: 'attention', only, limit: 50 }, NOW),
      );
      expect(page.nextCursor).toBeNull();
      return page.items.length;
    };
    as([E, d.people.executive]);
    const toApprove = await lineOf('purchase_orders_to_approve');
    // The small and the large draft; a reorder the system wrote is an alert, not an order to approve.
    expect(toApprove?.count).toBeGreaterThanOrEqual(2);
    expect(await rowsOf(d.people.executive, 'approve')).toBe(toApprove?.count);
    as([E, d.people.general_manager]);
    const late = await lineOf('purchase_orders_late');
    expect(late?.count).toBeGreaterThanOrEqual(1);
    expect(await rowsOf(d.people.general_manager, 'late')).toBe(late?.count);
  });

  it('leave and claims of a team lead are the rows waiting on their screens', async () => {
    const lead = d.people.sales_team_lead;
    as([E, lead]);
    const lines = waitingLines(await data(homeWaiting()));
    const leave = await inCompany(lead, E, (c) => getLeaveScreen(c));
    expect(leave.toDecide.map((r) => r.id)).toEqual([d.leaves.asked]);
    expect(lines.find((l) => l.kind === 'leave_to_decide')?.count).toBe(1);
    const claims = await inCompany(lead, E, (c) =>
      listExpenseClaims(c, { entityId: E, view: 'waiting' }),
    );
    expect(claims.items.map((r) => r.id)).toEqual([d.claims.team]);
    expect(lines.find((l) => l.kind === 'claims_to_check')?.count).toBe(1);
  });
});

describe('what a person may not read', () => {
  it('refuses a kind their role does not read and a company they hold no role in', async () => {
    as([E, d.people.tele_caller_cc]);
    expect(await homeWaitingList({ kind: 'orders_held', entityId: E })).toMatchObject({
      ok: false,
      error: 'forbidden',
    });
    expect(await homeWaitingList({ kind: 'callbacks_late', entityId: OTHER })).toMatchObject({
      ok: false,
      error: 'forbidden',
    });
    expect(await homeWaitingList({ kind: 'users', entityId: E })).toMatchObject({ ok: false });
  });

  it('leaves out a line whose grant an Admin took away, and keeps the others', async () => {
    const permissions = d.people.executive.permissions.filter((g) => g.key !== 'pricing.read');
    as([E, { ...d.people.executive, permissions }]);
    const kinds = (await data(homeWaiting())).map((p) => p.kind);
    expect(kinds).toContain('orders_held');
    expect(kinds).not.toContain('price_lists_unpriced');
  });

  it('answers nothing to somebody who is not signed in', async () => {
    as();
    expect(await homeWaiting()).toMatchObject({ ok: false, error: 'unauthorized' });
    expect(await homeDayLanes()).toMatchObject({ ok: false, error: 'unauthorized' });
  });
});

describe('a part that fails', () => {
  it('says so with a reference, is never a zero, and leaves the other parts', async () => {
    as([E, d.people.executive]);
    const read = HOME_WAITING_READS.orders_held;
    HOME_WAITING_READS.orders_held = () => Promise.reject(new Error('no answer'));
    try {
      const failed = await homeWaiting();
      expect(failed).toMatchObject({ ok: false, error: 'internal' });
      expect(failed.ok ? undefined : failed.reference).toBeTruthy();
      expect((await homeDayLanes()).ok).toBe(true);
      expect((await homePastDues('executive')).ok).toBe(true);
      expect((await homeOrdersMonth()).ok).toBe(true);
    } finally {
      HOME_WAITING_READS.orders_held = read;
    }
    expect((await homeWaiting()).ok).toBe(true);
  });
});

describe('the lanes of the day', () => {
  it('gives each role its own and shows a person of two roles both', async () => {
    const lanes = async () => (await data(homeDayLanes())).lanes.map((l) => l.lane);
    as([E, d.people.tele_caller_cc]);
    expect(await lanes()).toEqual(['callbacks']);
    as([E, d.people.tele_caller_lc]);
    expect(await lanes()).toEqual(['callbacks', 'quotes']);
    as([E, d.people.general_manager]);
    expect(await lanes()).toEqual(['visits', 'left', 'to_leave']);
    as([E, d.both], [OTHER, twin.both]);
    expect((await lanes()).sort()).toEqual(['callbacks', 'left', 'to_leave', 'visits']);
  });

  it('names whose the lanes of a team are, and what a caller does next', async () => {
    as([E, d.people.sales_team_lead]);
    const team = await data(homeDayLanes());
    expect(team.lanes.length).toBeGreaterThan(0);
    expect(team.lanes.every((l) => l.person !== null)).toBe(true);
    as([E, d.people.tele_caller_cc]);
    const own = await data(homeDayLanes());
    expect(own.next.map((n) => n.id)).toEqual([d.leads.dueLater]);
  });
});
