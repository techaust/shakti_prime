import {
  HOME_WAITING_KINDS,
  newId,
  STAFF_ROLE_KEYS,
  type HomeWaitingDto,
  type Principal,
  type StaffRoleKey,
} from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import { asMigrator, closeDb, principalFor } from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { unassignedLeadsSql } from '../../src/ai/chief/checks';
import { listChatsAcross } from '../../src/queries/messaging/chats';
import { listExpenseClaims } from '../../src/queries/finance/expense-approval';
import { getLeaveScreen } from '../../src/queries/hr/hr';
import { listCallQueue, listTeamQueues } from '../../src/queries/calls/call-queue';
import { readPurchaseOrderReport } from '../../src/queries/inventory/reports';
import { listSalesOrders } from '../../src/queries/sales/list-orders';
import { readAgeing } from '../../src/queries/finance/ageing';
import {
  homeCallbacks,
  homeChatsWaiting,
  homeLateCallbacks,
  homeLateFirstCalls,
  homeLeadsWithoutOwner,
  homeNewLeads,
  homeTeamCallbacks,
  homeTeamCallsLate,
} from '../../src/queries/home/calls';
import {
  homeLeadsHandedOver,
  homeOrdersPaymentLate,
  homeQuotesToday,
  homeQuotesUnanswered,
} from '../../src/queries/home/converter';
import {
  homeDispatches,
  homeDispatchesToCollect,
  homeDispatchesWithoutEway,
  homePurchaseOrdersLate,
  homePurchaseOrdersToApprove,
} from '../../src/queries/home/goods';
import { homeHeldOrders, homeOrdersByDay, homeUnpricedLists } from '../../src/queries/home/orders';
import { homePastDue } from '../../src/queries/home/past-due';
import { homeClaimsToCheck, homeLeaveToDecide } from '../../src/queries/home/answers';
import { HOME_WAITING_READS } from '../../src/queries/home/kinds';
import { homePeople } from '../../src/queries/home/people';
import { homeLateProjects, homeOwnVisits, homeVisits } from '../../src/queries/home/projects';
import { homeToday, type HomeCtx } from '../../src/queries/home/waiting';
import { scheduleBoard } from '../../src/queries/projects/schedule-board';
import { homeWeek } from '../../src/queries/home/week';
import {
  DAY,
  HOUR,
  homeDayClock,
  removeHomeDay,
  seedHomeDay,
  type HomeDayData,
} from '@shakti/db/testing';

// Home's day (docs/runs/phase7/vs-home.md): every read by role (who is refused, who is answered),
// by company (another company's rows never seen, rights in one company only, another role in each)
// and with its figures, over the same fixture made in two companies.

const E = 3;
const OTHER = 2;
const NOW = homeDayClock();
const SHARED = newId();
let d: HomeDayData;
let twin: HomeDayData;
/** The company's counts at the same clock before the fixture was made. */
let before: Awaited<ReturnType<typeof companyFigures>>;

/** Reads in one company of the person's, as Home does (`inEach`). */
const read = <T>(who: Principal, query: (ctx: HomeCtx) => Promise<T>, entityId = E): Promise<T> =>
  withRequestContext(who, { entityIds: [entityId] }, query);

const refused = { code: 'forbidden' };

/** Every row of a waiting line, page after page, with the first page. */
async function walk(
  who: Principal,
  query: (ctx: HomeCtx, input: unknown) => Promise<HomeWaitingDto>,
  entityId = E,
): Promise<{ first: HomeWaitingDto; ids: string[]; rows: HomeWaitingDto['rows'] }> {
  const first = await read(who, (c) => query(c, { limit: 50 }), entityId);
  const rows = [...first.rows];
  let next = first.next;
  while (next !== null) {
    const cursor = next;
    const page = await read(who, (c) => query(c, { limit: 50, cursor }), entityId);
    expect(page.count).toBe(first.count);
    rows.push(...page.rows);
    next = page.next;
  }
  return { first, ids: rows.map((r) => r.id), rows };
}

async function companyFigures(entityId: number) {
  const exec = principalFor('executive', [entityId]);
  const hr = principalFor('hr_admin', [entityId]);
  const [goods, people, pastDue] = [
    await read(exec, (c) => homeDispatches(c, NOW), entityId),
    await read(hr, (c) => homePeople(c, {}, NOW), entityId),
    await read(exec, (c) => homePastDue(c, {}, NOW), entityId),
  ];
  return { goods, people, pastDue };
}

let limits: { id: string; minutes: number | null }[] = [];

beforeAll(async () => {
  limits = await asMigrator(
    (m) => m<{ id: string; minutes: number | null }[]>`
      select id, first_contact_sla_minutes as minutes from pipelines`,
  );
  await asMigrator(
    (m) => m`update pipelines set first_contact_sla_minutes = 60 where key = 'farmer_pumps'`,
  );
  before = await companyFigures(E);
  d = await seedHomeDay(E, NOW, { id: SHARED, role: 'tele_caller_lc' });
  twin = await seedHomeDay(OTHER, NOW, { id: SHARED, role: 'general_manager' });
});

afterAll(async () => {
  await removeHomeDay(d);
  await removeHomeDay(twin);
  await asMigrator(async (m) => {
    for (const p of limits) {
      await m`update pipelines set first_contact_sla_minutes = ${p.minutes} where id = ${p.id}`;
    }
  });
  await closeDb();
});

const ALL = STAFF_ROLE_KEYS;
const except = (...roles: StaffRoleKey[]) => ALL.filter((r) => !roles.includes(r));

/** Every read, and the staff roles it answers; every other staff role and every agent is refused. */
const READS: Record<
  string,
  { run: (c: HomeCtx) => Promise<unknown>; roles: readonly StaffRoleKey[] }
> = {
  homeCallbacks: {
    run: (c) => homeCallbacks(c, NOW),
    roles: [
      'executive',
      'general_manager',
      'sales_team_lead',
      'tele_caller_cc',
      'tele_caller_lc',
      'store_manager',
    ],
  },
  homeLateCallbacks: {
    run: (c) => homeLateCallbacks(c, {}, NOW),
    roles: [
      'executive',
      'general_manager',
      'sales_team_lead',
      'tele_caller_cc',
      'tele_caller_lc',
      'store_manager',
    ],
  },
  homeTeamCallbacks: {
    run: (c) => homeTeamCallbacks(c, NOW),
    roles: ['executive', 'general_manager', 'sales_team_lead'],
  },
  homeTeamCallsLate: {
    run: (c) => homeTeamCallsLate(c, {}, NOW),
    roles: ['executive', 'general_manager', 'sales_team_lead'],
  },
  homeChatsWaiting: {
    run: (c) => homeChatsWaiting(c),
    roles: [
      'executive',
      'general_manager',
      'sales_team_lead',
      'tele_caller_cc',
      'tele_caller_lc',
      'store_manager',
    ],
  },
  homeLateFirstCalls: {
    run: (c) => homeLateFirstCalls(c, {}, NOW),
    roles: ['executive', 'general_manager', 'sales_team_lead', 'project_manager', 'accounts'],
  },
  homeLeadsWithoutOwner: {
    run: (c) => homeLeadsWithoutOwner(c),
    roles: ['executive', 'general_manager', 'sales_team_lead', 'project_manager', 'accounts'],
  },
  homeLeadsHandedOver: {
    run: (c) => homeLeadsHandedOver(c, {}, NOW),
    roles: except('inventory_manager', 'field_engineer', 'hr_admin'),
  },
  homeQuotesToday: {
    run: (c) => homeQuotesToday(c, {}, NOW),
    roles: except('inventory_manager', 'field_engineer', 'hr_admin'),
  },
  homeQuotesUnanswered: {
    run: (c) => homeQuotesUnanswered(c, {}, NOW),
    roles: except('inventory_manager', 'field_engineer', 'hr_admin'),
  },
  homeOrdersPaymentLate: {
    run: (c) => homeOrdersPaymentLate(c, {}, NOW),
    roles: ['executive', 'general_manager', 'sales_team_lead', 'tele_caller_lc', 'accounts'],
  },
  homeHeldOrders: {
    run: (c) => homeHeldOrders(c, {}, NOW),
    roles: ['executive', 'general_manager', 'project_manager', 'accounts'],
  },
  homeOrdersByDay: {
    run: (c) => homeOrdersByDay(c, NOW),
    roles: ['executive', 'general_manager', 'project_manager', 'accounts'],
  },
  homeUnpricedLists: {
    run: (c) => homeUnpricedLists(c, {}, NOW),
    roles: except('inventory_manager', 'field_engineer', 'hr_admin'),
  },
  homePastDue: {
    run: (c) => homePastDue(c, {}, NOW),
    roles: ['executive', 'general_manager', 'sales_team_lead', 'tele_caller_lc', 'accounts'],
  },
  homeLateProjects: {
    run: (c) => homeLateProjects(c, {}, NOW),
    roles: ['executive', 'general_manager', 'project_manager', 'accounts'],
  },
  homeVisits: {
    run: (c) => homeVisits(c, NOW),
    roles: ['executive', 'general_manager', 'project_manager', 'accounts'],
  },
  homeOwnVisits: {
    run: (c) => homeOwnVisits(c, NOW),
    roles: [
      'executive',
      'general_manager',
      'tele_caller_lc',
      'project_manager',
      'field_engineer',
      'accounts',
    ],
  },
  homeDispatches: {
    run: (c) => homeDispatches(c, NOW),
    roles: [
      'executive',
      'general_manager',
      'store_manager',
      'inventory_manager',
      'project_manager',
      'accounts',
    ],
  },
  homeDispatchesWithoutEway: {
    run: (c) => homeDispatchesWithoutEway(c),
    roles: [
      'executive',
      'general_manager',
      'store_manager',
      'inventory_manager',
      'project_manager',
      'accounts',
    ],
  },
  homeDispatchesToCollect: {
    run: (c) => homeDispatchesToCollect(c),
    roles: [
      'executive',
      'general_manager',
      'store_manager',
      'inventory_manager',
      'project_manager',
      'accounts',
    ],
  },
  homePurchaseOrdersToApprove: {
    run: (c) => homePurchaseOrdersToApprove(c, {}, NOW),
    roles: [
      'executive',
      'general_manager',
      'store_manager',
      'inventory_manager',
      'project_manager',
      'accounts',
    ],
  },
  homeWeek: {
    run: (c) => homeWeek(c, NOW),
    roles: ['executive', 'general_manager', 'project_manager', 'accounts'],
  },
  homeNewLeads: {
    run: (c) => homeNewLeads(c, {}, NOW),
    roles: [
      'executive',
      'general_manager',
      'sales_team_lead',
      'tele_caller_cc',
      'tele_caller_lc',
      'store_manager',
    ],
  },
  homePurchaseOrdersLate: {
    run: (c) => homePurchaseOrdersLate(c, {}, NOW),
    roles: [
      'executive',
      'general_manager',
      'store_manager',
      'inventory_manager',
      'project_manager',
      'accounts',
    ],
  },
  homeLeaveToDecide: {
    run: (c) => homeLeaveToDecide(c),
    roles: ['executive', 'general_manager', 'sales_team_lead', 'hr_admin'],
  },
  homeClaimsToCheck: {
    run: (c) => homeClaimsToCheck(c),
    roles: ['executive', 'general_manager', 'sales_team_lead', 'project_manager', 'accounts'],
  },
  homePeople: {
    run: (c) => homePeople(c, {}, NOW),
    roles: ['executive', 'general_manager', 'project_manager', 'hr_admin'],
  },
};

describe('who each read answers', () => {
  for (const [name, { run, roles }] of Object.entries(READS)) {
    it(`${name}: ${roles.join(', ')} and nobody else`, async () => {
      const answered: string[] = [];
      for (const role of ALL) {
        const outcome = await read(d.people[role], run).then(
          () => 'answered',
          (e: unknown) => (e as { code?: string }).code ?? String(e),
        );
        expect({ role, outcome }).toEqual({
          role,
          outcome: roles.includes(role) ? 'answered' : 'forbidden',
        });
        if (outcome === 'answered') answered.push(role);
      }
      expect(answered).toHaveLength(roles.length);
      await expect(read(principalFor('agent:chief', [E]), run)).rejects.toMatchObject(refused);
      await expect(read(principalFor('system:workers', [E]), run)).rejects.toMatchObject(refused);
    });
  }
});

describe('one company at a time', () => {
  for (const [name, { run, roles }] of Object.entries(READS)) {
    it(`${name}: never two companies in one read, nor a company the person has no role in`, async () => {
      const role = roles[0];
      if (role === undefined) throw new Error('a read nobody may run');
      const wide = principalFor(role, [E, OTHER]);
      await expect(withRequestContext(wide, {}, run)).rejects.toMatchObject({
        code: 'validation_failed',
      });
      await expect(read(principalFor(role, [E]), run, OTHER)).rejects.toMatchObject(refused);
    });
  }

  it('answers a person with another role in each company by the role they hold there', async () => {
    // A Lead Converter in the first company and the General Manager of the second.
    expect(d.both.id).toBe(twin.both.id);
    const mine = await read(d.both, (c) => homeCallbacks(c, NOW));
    const theirs = await read(twin.both, (c) => homeCallbacks(c, NOW), OTHER);
    expect(mine.lane.marks.map((m) => m.opens)).toEqual([d.leads.bothOwn]);
    expect(theirs.lane.marks.map((m) => m.opens)).toEqual([twin.leads.bothOwn]);
    const quotes = await read(d.both, (c) => homeQuotesToday(c, {}, NOW));
    expect(quotes.waiting.rows.map((r) => r.id)).toEqual([d.quotes.boths]);
    // The company's reads open only where they are its General Manager.
    await expect(read(d.both, (c) => homeLeadsWithoutOwner(c))).rejects.toMatchObject(refused);
    await expect(read(d.both, (c) => homeWeek(c, NOW))).rejects.toMatchObject(refused);
    await expect(read(d.both, (c) => homeDispatches(c, NOW))).rejects.toMatchObject(refused);
    const second = await walk(twin.both, homeLeadsWithoutOwner, OTHER);
    expect(second.ids).toEqual(
      expect.arrayContaining([twin.leads.noOwner, twin.leads.noOwnerTeam]),
    );
    expect(second.ids).not.toContain(d.leads.noOwner);
  });
});

/** What a kind must list and must not, for one reader; the twins of `never` are checked as well. */
async function lists(
  who: Principal,
  query: (ctx: HomeCtx, input: unknown) => Promise<HomeWaitingDto>,
  group: keyof HomeDayData,
  want: readonly string[],
  never: readonly string[],
) {
  const mine = d[group] as Record<string, string>;
  const theirs = twin[group] as Record<string, string>;
  const all = await walk(who, query);
  // The count is the set the list opens on: every record once, none more.
  expect(all.first.count).toBe(all.ids.length);
  expect(new Set(all.ids).size).toBe(all.ids.length);
  const ats = all.rows.map((r) => Date.parse(r.at));
  expect(ats).toEqual([...ats].sort((x, y) => x - y));
  expect(all.first.at).toBe(all.rows[0]?.at ?? null);
  expect(all.first.entityId).toBe(E);
  const held = Object.entries(mine).filter(([, id]) => all.ids.includes(id));
  expect(held.map(([key]) => key).sort()).toEqual([...want].sort());
  for (const key of never) expect(all.ids).not.toContain(mine[key]);
  // Not one row of the same fixture in the other company.
  for (const id of Object.values(theirs)) expect(all.ids).not.toContain(id);
  // Home's own line names the first three of the same list.
  const line = await read(who, (c) => query(c, {}));
  expect(line.count).toBe(all.ids.length);
  expect(line.rows.map((r) => r.id)).toEqual(all.ids.slice(0, 3));
  return {
    ...all,
    row: (key: string) => {
      const found = all.rows.find((r) => r.id === mine[key]);
      if (found === undefined) throw new Error(`no row ${key}`);
      return found;
    },
  };
}

const at = (ms: number) => new Date(NOW.getTime() + ms).toISOString();

describe('callbacks', () => {
  it('puts the person’s own of today on the line, counts the late ones and names the next', async () => {
    const me = d.people.tele_caller_cc;
    const mine = await read(me, (c) => homeCallbacks(c, NOW));
    expect(mine.lane).toMatchObject({ lane: 'callbacks', entityId: E, more: 0 });
    expect(mine.lane.marks.map((m) => [m.opens, m.tone, m.startsAt])).toEqual([
      [d.leads.calledToday, 'done', at(-2 * HOUR)],
      [d.leads.lateToday, 'late', at(-HOUR)],
      [d.leads.dueLater, 'to_come', at(2 * HOUR)],
    ]);
    expect(mine.lane.marks[0]).toMatchObject({
      name: `Home farmer ${d.tag}`,
      place: `Village ${d.tag}`,
    });
    expect(mine.late).toMatchObject({ kind: 'callbacks_late', count: 2, at: at(-3 * DAY) });
    expect(mine.late.rows.map((r) => r.id)).toEqual([d.leads.lateDays, d.leads.lateToday]);
    expect(mine.next).toMatchObject({ id: d.leads.dueLater, at: at(2 * HOUR) });
    // A team lead's own are their own, not the team's.
    const lead = await read(d.people.sales_team_lead, (c) => homeCallbacks(c, NOW));
    expect(lead).toMatchObject({ late: { count: 0, at: null, rows: [] }, next: null });
    expect(lead.lane.marks).toEqual([]);
  });

  it('gives a team lead a lane a caller of the team, and a company reader every caller', async () => {
    const of = (t: Awaited<ReturnType<typeof homeTeamCallbacks>>, who: Principal) =>
      t.lanes.find((x) => x.person?.id === who.id)?.marks.map((m) => m.opens);
    const team = await read(d.people.sales_team_lead, (c) => homeTeamCallbacks(c, NOW));
    expect(of(team, d.people.tele_caller_cc)).toEqual([d.leads.lateToday, d.leads.dueLater]);
    expect(of(team, d.people.tele_caller_lc)).toEqual([d.leads.handedCalled]);
    expect(of(team, d.both)).toEqual([d.leads.bothOwn]);
    expect(team.moreLanes).toBe(0);
    expect(team.lanes.map((x) => [x.person?.id, x.late])).toEqual([
      [d.people.tele_caller_cc.id, 1],
      [d.both.id, 0],
      [d.people.tele_caller_lc.id, 0],
    ]);
    // Whose call was due first comes first.
    const firsts = team.lanes.map((x) => x.marks[0]?.startsAt ?? '');
    expect(firsts).toEqual([...firsts].sort());
    // The other company's callers, and in this one the other team's lead reads none of these.
    const all = [...team.lanes].flatMap((x) => x.marks.map((m) => m.opens));
    for (const id of Object.values(twin.leads)) expect(all).not.toContain(id);
    const outsider = await read({ ...d.people.sales_team_lead, teamId: d.otherTeam }, (c) =>
      homeTeamCallbacks(c, NOW),
    );
    expect(outsider.lanes).toEqual([]);
  });
});

describe('homeTeamCallbacks of a full day', () => {
  it('has the first late call and the next two of a caller, and counts the rest', async () => {
    const cc = d.people.tele_caller_cc.id;
    const add = [-90, -80, -30, 180, 200, 240].map((min) => ({ id: newId(), due: min * 60_000 }));
    await asMigrator(async (m) => {
      for (const { id, due } of add) {
        await m`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, team_id, kind,
                                   due_at, state, created_by)
          values (${id}, ${E}, ${d.leads.dueTomorrow}, ${d.accounts.farmer}, ${cc}, ${d.team},
                  'callback', ${at(due)}::timestamptz, 'open', ${cc})`;
      }
    });
    try {
      const { lanes } = await read(d.people.sales_team_lead, (c) => homeTeamCallbacks(c, NOW));
      const own = lanes.find((x) => x.person?.id === cc);
      expect(own?.marks.map((m) => [m.tone, m.startsAt])).toEqual([
        ['late', at(-1.5 * HOUR)],
        ['to_come', at(2 * HOUR)],
        ['to_come', at(3 * HOUR)],
      ]);
      expect(own).toMatchObject({ late: 4, more: 5 });
    } finally {
      await asMigrator((m) => m`delete from tasks where id = any(${add.map((x) => x.id)}::uuid[])`);
    }
  });
});

describe('homeTeamCallsLate', () => {
  const query = (c: HomeCtx, input: unknown) => homeTeamCallsLate(c, input, NOW);
  const peopleOf = (x: Awaited<ReturnType<typeof homeTeamCallsLate>>) =>
    x.people.map((p) => [p.person.id, p.count, p.first, p.at]);

  it('counts the late callbacks and first calls of everybody in the team, one a lead', async () => {
    const team = await lists(
      d.people.sales_team_lead,
      query,
      'leads',
      ['lateDays', 'lateToday', 'firstLate'],
      ['noOwnerTeam', 'firstLateOther', 'calledToday', 'archived', 'dueLater'],
    );
    expect(team.row('firstLate')).toMatchObject({
      reason: 'first_call',
      at: at(-2 * HOUR),
      person: { id: d.people.tele_caller_cc.id },
    });
    expect(team.row('lateDays')).toMatchObject({ reason: 'callback', at: at(-3 * DAY) });
    const line = await read(d.people.sales_team_lead, (c) => homeTeamCallsLate(c, {}, NOW));
    expect(peopleOf(line)).toEqual([[d.people.tele_caller_cc.id, 3, 1, at(-3 * DAY)]]);
    // A company reader has every team's.
    const gm = await read(d.people.general_manager, (c) => homeTeamCallsLate(c, {}, NOW));
    expect(gm.people.find((p) => p.person.id === d.otherCaller.id)).toMatchObject({
      count: 1,
      first: 1,
    });
    expect(gm.people.reduce((n, p) => n + p.count, 0)).toBe(gm.count);
  });

  it('has a Lead Converter’s late call, which no calling queue holds, and one person’s part', async () => {
    const lc = d.people.tele_caller_lc.id;
    await asMigrator(async (m) => {
      await m`update opportunities set stage_id = (
                select id from pipeline_stages where key = 'qualified' and pipeline_id = (
                  select pipeline_id from opportunities where id = ${d.leads.handedCalled}))
               where id = ${d.leads.handedCalled}`;
      await m`update tasks set due_at = ${at(-HOUR)}::timestamptz
               where opportunity_id = ${d.leads.handedCalled}`;
    });
    try {
      const lead = d.people.sales_team_lead;
      const line = await read(lead, (c) => homeTeamCallsLate(c, {}, NOW));
      expect(peopleOf(line)).toEqual([
        [d.people.tele_caller_cc.id, 3, 1, at(-3 * DAY)],
        [lc, 1, 0, at(-HOUR)],
      ]);
      const queues = await read(lead, (c) => listTeamQueues(c, {}, NOW));
      expect(queues.find((q) => q.callerId === lc)?.due ?? 0).toBe(0);
      const own = await read(lead, (c) => query(c, { personId: lc }));
      expect(own.count).toBe(1);
      expect(own.rows.map((r) => r.id)).toEqual([d.leads.handedCalled]);
      const others = await read(lead, (c) => query(c, { personId: d.otherCaller.id }));
      expect(others).toMatchObject({ count: 0, rows: [] });
    } finally {
      await asMigrator(async (m) => {
        await m`update tasks set due_at = ${at(4 * HOUR)}::timestamptz
                 where opportunity_id = ${d.leads.handedCalled}`;
        await m`update opportunities set stage_id = (
                  select stage_id from opportunities where id = ${d.leads.handedOver})
                 where id = ${d.leads.handedCalled}`;
      });
    }
  });
});

describe('homeChatsWaiting', () => {
  it('counts exactly the chats the messages list shows the same person', async () => {
    for (const [who, ids] of [
      [d.people.tele_caller_cc, [d.threads.callers]],
      [d.people.tele_caller_lc, [d.threads.converters]],
      [d.people.sales_team_lead, [d.threads.callers, d.threads.converters]],
    ] as const) {
      const waiting = await read(who, (c) => homeChatsWaiting(c));
      expect(waiting.count).toBe(ids.length);
      expect(waiting.rows.map((r) => r.id).sort()).toEqual([...ids].sort());
      const list = await read(who, (c) =>
        listChatsAcross(c.principal, (_, part) => part(c), { view: 'waiting', limit: 50 }),
      );
      expect(list.items.map((i) => i.id).sort()).toEqual([...ids].sort());
      // The list of those that wait begins with the one that has waited longest.
      expect(waiting.at).toBe(list.items[0]?.lastInboundAt);
    }
    const gm = await lists(
      d.people.general_manager,
      homeChatsWaiting,
      'threads',
      ['callers', 'converters'],
      ['answered'],
    );
    expect(gm.row('callers').name).toBe(`Home farmer ${d.tag}`);
  });
});

describe('homeLateFirstCalls', () => {
  const query = (c: HomeCtx, input: unknown) => homeLateFirstCalls(c, input, NOW);
  it('names the leads past the first-call limit and who holds them', async () => {
    const gm = await lists(
      d.people.general_manager,
      query,
      'leads',
      ['firstLate', 'firstLateOther', 'noOwner', 'noOwnerTeam'],
      ['firstInTime', 'lateToday', 'archived'],
    );
    expect(gm.first.limitSet).toBe(true);
    expect(gm.row('firstLate')).toMatchObject({
      at: at(-2 * HOUR),
      person: { id: d.people.tele_caller_cc.id },
    });
    expect(gm.row('noOwner').person).toBeNull();
    const all = await read(d.people.general_manager, (c) => homeLateFirstCalls(c, {}, NOW));
    expect(all.people.find((x) => x.person?.id === d.otherCaller.id)).toMatchObject({
      count: 1,
      at: at(-5 * HOUR),
    });
    expect(all.people.reduce((n, x) => n + x.count, 0)).toBe(all.count);
    // The team lead reads their team's alone.
    const team = await lists(
      d.people.sales_team_lead,
      query,
      'leads',
      ['firstLate', 'noOwnerTeam'],
      ['firstLateOther', 'noOwner'],
    );
    expect(team.first.count).toBe(2);
  });

  it('says so when no first-call limit is set, and counts nothing', async () => {
    await asMigrator((m) => m`update pipelines set first_contact_sla_minutes = null`);
    try {
      const none = await read(d.people.general_manager, (c) => homeLateFirstCalls(c, {}, NOW));
      expect(none).toMatchObject({ limitSet: false, count: 0, at: null, rows: [], people: [] });
    } finally {
      await asMigrator(
        (m) => m`update pipelines set first_contact_sla_minutes = 60 where key = 'farmer_pumps'`,
      );
    }
  });
});

describe('homeLeadsWithoutOwner', () => {
  it('lists the open leads nobody owns, as many as the morning check counts', async () => {
    const gm = d.people.general_manager;
    const mine = await lists(
      gm,
      homeLeadsWithoutOwner,
      'leads',
      ['noOwner', 'noOwnerTeam'],
      ['firstLate'],
    );
    const [check] = (await read(gm, (c) =>
      c.tx.execute(unassignedLeadsSql([E], NOW)),
    )) as unknown as {
      n: number;
    }[];
    expect(mine.first.count).toBe(check?.n);
    expect(mine.row('noOwner')).toMatchObject({ place: `Village ${d.tag}`, person: null });
    const team = await lists(
      d.people.sales_team_lead,
      homeLeadsWithoutOwner,
      'leads',
      ['noOwnerTeam'],
      ['noOwner'],
    );
    expect(team.first.count).toBe(1);
  });
});

describe('the Lead Converter’s lines', () => {
  it('counts the leads handed over and not called since by their new owner', async () => {
    const mine = await lists(
      d.people.tele_caller_lc,
      (c, input) => homeLeadsHandedOver(c, input, NOW),
      'leads',
      ['handedOver'],
      ['handedCalled', 'lockPassed'],
    );
    expect(mine.first).toMatchObject({ kind: 'leads_handed_over', time: 'until', count: 1 });
    expect(mine.row('handedOver').at).toBe(at(10 * HOUR));
  });

  it('puts the quotes that end today on the line and in one waiting line', async () => {
    const me = d.people.tele_caller_lc;
    const mine = await lists(
      me,
      (c, input) => homeQuotesToday(c, input, NOW).then((r) => r.waiting),
      'quotes',
      ['today', 'draftToday'],
      ['ranOut', 'accepted', 'unanswered', 'callersToday'],
    );
    expect(mine.first).toMatchObject({ time: 'until', count: 2 });
    expect(mine.row('today')).toMatchObject({
      number: `HD/${d.quotes.today}`,
      name: `Home farmer ${d.tag}`,
      amount: '342000.00',
    });
    const { lane } = await read(me, (c) => homeQuotesToday(c, {}, NOW));
    expect(lane.lane).toBe('quotes');
    expect(lane.marks.map((m) => [m.opens, m.tone])).toEqual([
      [d.quotes.today, 'to_come'],
      [d.quotes.draftToday, 'to_come'],
    ]);
  });

  it('counts the sent quotes with no answer that still hold, those of today left out', async () => {
    const mine = await lists(
      d.people.tele_caller_lc,
      (c, input) => homeQuotesUnanswered(c, input, NOW),
      'quotes',
      ['unanswered'],
      ['today', 'draftToday', 'ranOut', 'accepted'],
    );
    expect(mine.first).toMatchObject({ time: 'since', at: at(-9 * DAY) });
  });

  it('counts the person’s own orders with a payment past its day, with what is still owed', async () => {
    const query = (c: HomeCtx, input: unknown) => homeOrdersPaymentLate(c, input, NOW);
    const mine = await lists(d.people.tele_caller_lc, query, 'orders', ['payLate'], ['payLater']);
    expect(mine.row('payLate')).toMatchObject({
      number: `HD/${d.orders.payLate}`,
      name: `Home farmer ${d.tag}`,
      amount: '115000.25',
      days: 5,
    });
    // The order of a dealer they look after is theirs too; nobody else's is.
    const accounts = await lists(
      d.people.accounts,
      query,
      'orders',
      ['payLateDealer'],
      ['payLate'],
    );
    expect(accounts.first.count).toBe(1);
    const gm = await read(d.people.general_manager, (c) => query(c, {}));
    expect(gm.count).toBe(0);
  });
});

describe('homeHeldOrders', () => {
  const query = (c: HomeCtx, input: unknown) => homeHeldOrders(c, input, NOW);
  it('names the held drafts, and why and by how much each is over the limit as of today', async () => {
    const exec = await lists(
      d.people.executive,
      query,
      'orders',
      ['held', 'heldNoLimit'],
      ['cancelledHeld', 'payLate'],
    );
    // Owed 40,000 and 60,000 of a confirmed order, 24,000 with this one, against 50,000.
    expect(exec.row('held')).toMatchObject({
      name: `Home dealer ${d.tag}`,
      amount: '24000.00',
      reason: 'credit_limit_exceeded',
      overBy: '74000.00',
      at: at(-2 * DAY),
    });
    expect(exec.row('heldNoLimit')).toMatchObject({ reason: 'credit_limit_missing', overBy: null });
    const gm = await lists(
      d.people.general_manager,
      query,
      'orders',
      ['held', 'heldNoLimit'],
      ['cancelledHeld'],
    );
    // The General Manager makes orders, and so reads the dealer's credit box.
    expect(gm.row('held')).toMatchObject({ reason: 'credit_limit_exceeded', overBy: '74000.00' });
  });

  it('tells everybody else that an order waits, and neither why nor by how much', async () => {
    const less = (...keys: string[]) => ({
      ...d.people.general_manager,
      permissions: d.people.general_manager.permissions.filter((p) => !keys.includes(p.key)),
    });
    for (const who of [
      less('sales.order.create'),
      less('sales.order.create', 'sales.order.confirm'),
    ]) {
      const held = await lists(who, query, 'orders', ['held', 'heldNoLimit'], ['cancelledHeld']);
      for (const row of held.rows) {
        expect(row).toMatchObject({ reason: null, overBy: null, ready: false });
      }
    }
  });

  it('says of one the dues or the limit have brought in order that it can be confirmed', async () => {
    const id = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into dealer_terms (id, entity_id, account_id, credit_limit, credit_days, created_by)
               select ${id}, so.entity_id, so.account_id, 124000.00, 30, so.created_by
                 from sales_orders so where so.id = ${d.orders.held}`,
    );
    try {
      const read = (who: Principal) =>
        lists(who, query, 'orders', ['held', 'heldNoLimit'], ['cancelledHeld']);
      const ready = { reason: null, overBy: null, ready: true };
      const exec = await read(d.people.executive);
      expect(exec.row('held')).toMatchObject(ready);
      expect(exec.row('heldNoLimit')).toMatchObject({ ready: false });
      expect((await read(d.people.general_manager)).row('held')).toMatchObject(ready);
    } finally {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`delete from dealer_terms where id = ${id}`;
        }),
      );
    }
  });
});

describe('homeOrdersByDay', () => {
  it('counts this month and last by day, and adds both up to the same day', async () => {
    const o = await read(d.people.executive, (c) => homeOrdersByDay(c, NOW));
    const day = new Date(NOW.getTime() + 5.5 * HOUR).getUTCDate();
    expect(o.today).toBe(day);
    const y = String(NOW.getUTCFullYear());
    expect([o.month, o.lastMonth]).toEqual([`${y}-03-01`, `${y}-02-01`]);
    const wanted = [
      { day: day - 8, orders: 1, value: '500.00' },
      { day: day - 5, orders: 1, value: '700.00' },
      { day: day - 1, orders: 1, value: '231000.50' },
      { day, orders: 1, value: '1000.25' },
    ];
    expect(o.thisMonthDays).toEqual(wanted);
    expect(o.toDate.thisMonth).toEqual({ orders: 4, value: '233200.75' });
    // February's order of the 27th is on its day and not in the sum to the same day; the dealer's of
    // 50 days ago is in it only when it fell in February.
    expect(o.lastMonthDays.at(-1)).toEqual({ day: 27, orders: 1, value: '900.00' });
    const early = o.lastMonthDays.filter((x) => x.day <= day);
    expect(o.toDate.lastMonth.orders).toBe(early.reduce((n, x) => n + x.orders, 0));
    expect(o.toDate.lastMonth.orders).toBe(o.lastMonthDays.reduce((n, x) => n + x.orders, 0) - 1);
    // Sales figures only.
    expect(JSON.stringify(o)).not.toMatch(/cost|margin/i);
  });
});

describe('homeUnpricedLists', () => {
  it('names the lists not yet live with items without a price, never another company’s', async () => {
    const exec = await lists(
      d.people.executive,
      (c, input) => homeUnpricedLists(c, input, NOW),
      'priceLists',
      ['draft'],
      ['archived'],
    );
    expect(exec.row('draft').missing).toBeGreaterThan(0);
    expect(exec.row('draft').name).toEqual(expect.any(String));
  });

  it('says how many are the group’s own, which every company answers', async () => {
    const run = (who: Principal, entityId: number) =>
      read(who, (c) => homeUnpricedLists(c, { limit: 50 }, NOW), entityId);
    const [was, wasTwin] = [
      await run(d.people.executive, E),
      await run(twin.people.executive, OTHER),
    ];
    expect(was.shared).toBe(wasTwin.shared);
    await asMigrator(
      (m) => m`update price_lists set entity_id = null where id = ${d.priceLists.draft}`,
    );
    try {
      const mine = await run(d.people.executive, E);
      const theirs = await run(twin.people.executive, OTHER);
      expect([mine.count, mine.shared]).toEqual([was.count, was.shared + 1]);
      expect([theirs.count, theirs.shared]).toEqual([wasTwin.count + 1, was.shared + 1]);
      expect(theirs.rows.map((r) => r.id)).toContain(d.priceLists.draft);
    } finally {
      await asMigrator(
        (m) => m`update price_lists set entity_id = ${E} where id = ${d.priceLists.draft}`,
      );
    }
  });
});

describe('homePastDue', () => {
  const query = (c: HomeCtx, input: unknown) => homePastDue(c, input, NOW);
  it('adds up what is past its day and no more, by customer and by age', async () => {
    const accounts = await lists(
      d.people.accounts,
      query,
      'accounts',
      ['farmer', 'dealer'],
      ['dealerFine'],
    );
    expect(accounts.row('farmer')).toMatchObject({ amount: '115000.25', days: 5 });
    expect(accounts.row('dealer')).toMatchObject({ amount: '60000.00', days: 40 });
    const now = await read(d.people.accounts, (c) => homePastDue(c, {}, NOW));
    const cents = (s: string) => Math.round(Number(s) * 100);
    const more = (key: 'first' | 'second' | 'third' | 'beyond') =>
      cents(now.buckets[key]) - cents(before.pastDue.buckets[key]);
    expect([more('first'), more('second'), more('third'), more('beyond')]).toEqual([
      11_500_025, 6_000_000, 0, 0,
    ]);
    expect(cents(now.amount) - cents(before.pastDue.amount)).toBe(17_500_025);
    expect(now.bucketDays).toEqual([30, 60, 90]);
    // With the money not yet due, it is the ageing view's own total for the same viewer.
    const ageing = await read(d.people.accounts, (c) => readAgeing(c, { entityId: E }, NOW));
    expect(now.buckets.second).toBe(ageing.totals.second);
    expect(now.buckets.beyond).toBe(ageing.totals.beyond);
    expect(cents(ageing.totals.total)).toBeGreaterThan(cents(now.amount));
  });

  it('answers a Lead Converter their own orders alone', async () => {
    const mine = await read(d.people.tele_caller_lc, (c) => homePastDue(c, {}, NOW));
    expect(mine).toMatchObject({ count: 1, amount: '115000.25' });
    expect(mine.rows.map((r) => r.id)).toEqual([d.accounts.farmer]);
  });
});

describe('homeLateProjects', () => {
  it('names the projects past their days, by the one clock of a step', async () => {
    const gm = await lists(
      d.people.general_manager,
      (c, input) => homeLateProjects(c, input, NOW),
      'projects',
      ['late'],
      ['visitToday', 'onHold', 'fresh', 'stepDone'],
    );
    expect(gm.first).toMatchObject({ kind: 'projects_late', time: 'since' });
    expect(gm.row('late')).toMatchObject({
      number: `HD/${d.projects.late}`,
      name: `Home farmer ${d.tag}`,
      place: `Village ${d.tag}`,
      person: { id: d.people.project_manager.id },
      days: 3,
      at: at(-10 * DAY),
      step: { key: 'installation', title: null },
    });
  });
});

describe('visits', () => {
  it('puts the company’s visits of the day on one lane, done, to come and missed', async () => {
    const v = await read(d.people.general_manager, (c) => homeVisits(c, NOW));
    expect(v).toMatchObject({ entityId: E, done: 1, toCome: 1, late: 1, proposed: 1 });
    // As many as the schedule shows of the day, the times not confirmed among them.
    const board = await read(d.people.project_manager, (c) =>
      scheduleBoard(c, { entityId: E, firstDay: homeToday(NOW).day, days: 1 }),
    );
    expect(v.lane.marks.map((m) => m.id)).toHaveLength(board.slots.length);
    expect(new Set(v.lane.marks.map((m) => m.id))).toEqual(new Set(board.slots.map((s) => s.id)));
    expect(v.lane.marks.map((m) => [m.id, m.opens, m.tone])).toEqual([
      [d.visits.missed, d.projects.stepDone, 'late'],
      [d.visits.done, d.projects.fresh, 'done'],
      [d.visits.toCome, d.projects.visitToday, 'to_come'],
      [d.visits.proposed, d.projects.late, 'proposed'],
    ]);
    expect(v.lane.marks[2]).toMatchObject({
      name: `Home farmer ${d.tag}`,
      place: `Village ${d.tag}`,
      endsAt: at(3 * HOUR),
      step: { key: 'installation', title: null },
    });
  });

  it('gives an engineer their own and their crew’s, today and next, never a colleague’s', async () => {
    const mine = await read(d.people.field_engineer, (c) => homeOwnVisits(c, NOW));
    expect(mine.lane.marks.map((m) => m.id)).toEqual([d.visits.done, d.visits.toCome]);
    expect(mine.next.map((m) => m.id)).toEqual([d.visits.crewTomorrow]);
    expect(mine.next[0]).toMatchObject({ who: `Home crew ${d.tag}`, name: `Home farmer ${d.tag}` });
    // A General Manager with no visit of their own has none here, though they read the company's.
    expect(mine.moreNext).toBe(0);
    const gm = await read(d.people.general_manager, (c) => homeOwnVisits(c, NOW));
    expect(gm.lane.marks).toEqual([]);
    expect(gm.next).toEqual([]);
  });
});

describe('an engineer’s visits beyond the ten next', () => {
  it('are counted, so that the page can say how many more there are', async () => {
    const ids = Array.from({ length: 12 }, () => newId());
    const me = d.people.field_engineer.id;
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        for (const [i, id] of ids.entries()) {
          await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at, ends_at, state,
                                               proposed_by, confirmed_at, confirmed_by, created_by)
            values (${id}, ${E}, ${d.projects.fresh},
                    (select id from project_milestones where project_id = ${d.projects.fresh}
                      order by position limit 1), ${me}, ${at((i + 3) * DAY)}, ${at((i + 3) * DAY + HOUR)},
                    'confirmed', ${me}, ${at(0)}, ${me}, ${me})`;
        }
      }),
    );
    try {
      const mine = await read(d.people.field_engineer, (c) => homeOwnVisits(c, NOW));
      expect(mine.next).toHaveLength(10);
      // The twelve, and the crew's of tomorrow.
      expect(mine.moreNext).toBe(3);
    } finally {
      await asMigrator((m) => m`delete from schedule_slots where id = any(${ids}::uuid[])`);
    }
  });
});

describe('dispatches', () => {
  it('shows what left today at its hour and what is ready since it was packed', async () => {
    const goods = await read(d.people.inventory_manager, (c) => homeDispatches(c, NOW));
    const left = goods.left.marks.filter((m) => Object.values(d.dispatches).includes(m.id));
    expect(left.map((m) => [m.id, m.startsAt, m.tone])).toEqual([
      [d.dispatches.arrived, at(-4 * HOUR), 'done'],
      [d.dispatches.left, at(-HOUR), 'done'],
    ]);
    expect(goods.delivered - before.goods.delivered).toBe(2);
    const size = (l: { marks: unknown[]; more: number }) => l.marks.length + l.more;
    expect(size(goods.toLeave) - size(before.goods.toLeave)).toBe(4);
    const ready = new Map(goods.toLeave.marks.map((m) => [m.id, m]));
    if (size(goods.toLeave) <= 12) {
      expect(ready.get(d.dispatches.noEway)).toMatchObject({ tone: 'late', allDay: false });
      expect(ready.get(d.dispatches.withEway)).toMatchObject({ tone: 'to_come' });
      expect(ready.get(d.dispatches.collect)).toMatchObject({ tone: 'to_come', allDay: true });
    }
    // A transfer's value is a cost, and no value of any dispatch is in the answer.
    expect(JSON.stringify(goods)).not.toMatch(/777777|612500|value|cost/i);
  });

  it('lists the ready ones whose e-way bill number is missing', async () => {
    const accounts = await lists(
      d.people.accounts,
      homeDispatchesWithoutEway,
      'dispatches',
      ['noEway', 'transferNoEway'],
      ['collect', 'withEway', 'draft', 'left'],
    );
    expect(accounts.row('noEway')).toMatchObject({ name: `Home farmer ${d.tag}`, amount: null });
    expect(JSON.stringify(accounts.rows)).not.toMatch(/777777|612500/);
  });

  it('lists what waits to be collected', async () => {
    const store = await lists(
      d.people.store_manager,
      homeDispatchesToCollect,
      'dispatches',
      ['collect'],
      ['noEway', 'withEway'],
    );
    expect(store.row('collect').at).toBe(at(-DAY));
  });
});

describe('homePurchaseOrdersToApprove', () => {
  const query = (c: HomeCtx, input: unknown) => homePurchaseOrdersToApprove(c, input, NOW);
  it('names the drafts for approval, their amounts only to who reads supplier rates', async () => {
    const want = ['small', 'large'];
    const never = ['reorder', 'approved'];
    const exec = await lists(d.people.executive, query, 'purchaseOrders', want, never);
    expect(exec.row('small')).toMatchObject({
      number: `HD/${d.purchaseOrders.small}`,
      name: `Home vendor ${d.tag}`,
      amount: '1180.00',
      mayDecide: true,
    });
    expect(exec.row('large')).toMatchObject({ amount: '1062000.00', mayDecide: true });
    // Neither the General Manager nor the Store Manager reads a rate, nor may they approve.
    for (const who of [d.people.general_manager, d.people.store_manager]) {
      const rows = await lists(who, query, 'purchaseOrders', want, never);
      expect(rows.rows.every((r) => r.amount === null && r.mayDecide === false)).toBe(true);
    }
    // Accounts reads the rates and approves nothing.
    const accounts = await lists(d.people.accounts, query, 'purchaseOrders', want, never);
    expect(accounts.row('large')).toMatchObject({
      amount: '1062000.00',
      mayDecide: false,
      reason: null,
    });
    // The Inventory Manager drafted both, and the large one is over their limit.
    const manager = await lists(d.people.inventory_manager, query, 'purchaseOrders', want, never);
    expect(manager.row('large')).toMatchObject({ mayDecide: false, reason: 'po_approval_limit' });
    expect(manager.row('small')).toMatchObject({ mayDecide: false, reason: 'po_self_approval' });
  });

  it('offers nobody the approval of an order to a vendor who was archived since', async () => {
    const archive = (active: boolean) =>
      asMigrator(
        (m) => m`update vendors set is_active = ${active} where name = ${`Home vendor ${d.tag}`}`,
      );
    await archive(false);
    try {
      const exec = await lists(d.people.executive, query, 'purchaseOrders', ['small', 'large'], []);
      expect(exec.row('small')).toMatchObject({ amount: '1180.00', mayDecide: false });
      expect(exec.row('large').mayDecide).toBe(false);
    } finally {
      await archive(true);
    }
  });
});

describe('homeWeek', () => {
  it('counts this week from Monday beside last week to the same day', async () => {
    const w = await read(d.people.general_manager, (c) => homeWeek(c, NOW));
    expect(w.days).toBe(3);
    expect(Date.parse(w.from) - Date.parse(w.lastFrom)).toBe(7 * DAY);
    expect(w.ordersConfirmed).toEqual({ thisWeek: 2, lastWeek: 1 });
    expect(w.firstCallLimitSet).toBe(true);
    // This week: the lead of Monday called in time; those of today and yesterday past the limit.
    expect(w.firstCallsInTime?.lastWeek).toEqual({ inTime: 1, of: 2 });
    expect(w.firstCallsInTime?.thisWeek.inTime).toBe(1);
    expect(w.visitsDone).toEqual({ thisWeek: 1, lastWeek: 1 });
    expect(w.dispatchesDelivered).toEqual({ thisWeek: 2, lastWeek: 1 });
  });

  it('leaves out each figure the reader has no grant for', async () => {
    const gm = d.people.general_manager;
    const without = (key: string): Principal => ({
      ...gm,
      permissions: gm.permissions.filter((g) => !g.key.startsWith(key)),
    });
    const noProjects = await read(without('projects.'), (c) => homeWeek(c, NOW));
    expect(noProjects.visitsDone).toBeNull();
    expect(noProjects.ordersConfirmed).not.toBeNull();
    const noStock = await read(without('inventory.'), (c) => homeWeek(c, NOW));
    expect(noStock.dispatchesDelivered).toBeNull();
  });
});

describe('homePeople', () => {
  it('says who is at work, on leave, off, later and not in yet, and why for nobody', async () => {
    const now = await read(d.people.hr_admin, (c) => homePeople(c, { limit: 50 }, NOW));
    const was = before.people;
    const more = (
      key: 'total' | 'atWork' | 'goneHome' | 'onLeave' | 'dayOff' | 'startsLater' | 'noShift',
    ) => now[key] - was[key];
    expect({
      total: more('total'),
      atWork: more('atWork'),
      goneHome: more('goneHome'),
      onLeave: more('onLeave'),
      dayOff: more('dayOff'),
      startsLater: more('startsLater'),
      noShift: more('noShift'),
      notIn: now.notIn.count - was.notIn.count,
    }).toEqual({
      total: 9,
      atWork: 1,
      goneHome: 1,
      onLeave: 1,
      dayOff: 2,
      startsLater: 1,
      noShift: 1,
      notIn: 2,
    });
    expect(
      now.atWork +
        now.goneHome +
        now.onLeave +
        now.dayOff +
        now.startsLater +
        now.noShift +
        now.notIn.count,
    ).toBe(now.total);
    const rows = await lists(
      d.people.hr_admin,
      (c, input) => homePeople(c, input, NOW).then((p) => p.notIn),
      'employees',
      ['notIn', 'askedForLeave'],
      ['atWork', 'goneHome', 'onLeave', 'startsLater', 'dayOff', 'noShift', 'hasLeft'],
    );
    // The shift began at 09:30, an hour and a half ago.
    expect(rows.row('notIn')).toMatchObject({ name: `Home not in ${d.tag}`, at: at(-1.5 * HOUR) });
    expect(JSON.stringify(now)).not.toMatch(/private reason/i);
  });
});

describe('a page of a waiting line', () => {
  it('refuses a cursor it did not make, a page over fifty and an unknown field', async () => {
    const gm = d.people.general_manager;
    for (const input of [{ cursor: 'x' }, { limit: 51 }, { limit: 0 }, { entityId: OTHER }]) {
      await expect(read(gm, (c) => homeLeadsWithoutOwner(c, input))).rejects.toMatchObject({
        code: 'validation_failed',
      });
      await expect(read(gm, (c) => homeLateProjects(c, input, NOW))).rejects.toMatchObject({
        code: 'validation_failed',
      });
    }
  });

  it('goes on after the last row, a row a page, without a gap or a repeat', async () => {
    const gm = d.people.general_manager;
    for (const query of [
      homeLeadsWithoutOwner,
      (c: HomeCtx, input: unknown) => homePastDue(c, input, NOW),
      (c: HomeCtx, input: unknown) => homeLateProjects(c, input, NOW),
    ] as const) {
      const all = await walk(gm, query);
      const ids: string[] = [];
      let cursor: string | undefined;
      for (let i = 0; i < Math.min(all.ids.length, 6); i += 1) {
        const page: HomeWaitingDto = await read(gm, (c) =>
          query(c, { limit: 1, ...(cursor === undefined ? {} : { cursor }) }),
        );
        ids.push(...page.rows.map((r) => r.id));
        expect(page.count).toBe(all.first.count);
        cursor = page.next ?? undefined;
      }
      expect(ids).toEqual(all.ids.slice(0, 6));
    }
  });
});

describe('homeNewLeads', () => {
  it('counts the caller’s own open leads nobody has called, as the queue lists them', async () => {
    const who = d.people.tele_caller_cc;
    const all = await walk(who, (c, input) => homeNewLeads(c, input, NOW));
    const queue = await read(who, (c) => listCallQueue(c, { limit: 50 }, NOW));
    const uncalled = queue.items
      .filter((i) => i.reason === 'first_call_late' || i.reason === 'not_called')
      .map((i) => i.opportunityId);
    expect(uncalled.length).toBeGreaterThan(0);
    expect([...all.ids].sort()).toEqual([...uncalled].sort());
    expect(all.first.late).toBe(queue.items.filter((i) => i.reason === 'first_call_late').length);
    expect(all.rows.every((r) => r.accountId !== null && r.name !== null)).toBe(true);
  });
});

describe('homePurchaseOrdersLate', () => {
  it('lists the orders the stock report calls overdue, with the days since they were due', async () => {
    const all = await walk(d.people.general_manager, (c, input) =>
      homePurchaseOrdersLate(c, input, NOW),
    );
    expect(all.ids).toContain(d.purchaseOrders.overdue);
    expect(all.ids).not.toContain(d.purchaseOrders.expected);
    expect(all.ids).not.toContain(twin.purchaseOrders.overdue);
    const row = all.rows.find((r) => r.id === d.purchaseOrders.overdue);
    expect(row).toMatchObject({ days: 9, name: expect.stringContaining('Home vendor') as string });
    // No amount: who may read a supplier's rates sees it on the order.
    expect(row?.amount).toBeNull();
    const report = await read(d.people.general_manager, (c) =>
      readPurchaseOrderReport(c, { entityId: E, view: 'overdue' }, NOW),
    );
    expect(JSON.stringify(report)).toContain(d.purchaseOrders.overdue);
  });
});

describe('homeLeaveToDecide', () => {
  it('lists what the leave page asks the same person to decide, never their own', async () => {
    for (const who of [d.people.sales_team_lead, d.people.hr_admin, d.people.general_manager]) {
      const all = await walk(who, homeLeaveToDecide);
      const page = await read(who, (c) => getLeaveScreen(c));
      expect(all.ids).toEqual(page.toDecide.map((r) => r.id));
      expect(all.ids).toContain(d.leaves.asked);
    }
    const lead = await walk(d.people.sales_team_lead, homeLeaveToDecide);
    expect(lead.ids).toEqual([d.leaves.asked]);
    const [row] = lead.rows;
    expect(row).toMatchObject({ name: expect.stringContaining('asked for leave') as string });
    expect(row?.from).not.toBeNull();
    expect(row?.to).not.toBeNull();
    // Why a person asks is theirs and the decider's page's to say.
    expect(JSON.stringify(lead.rows)).not.toContain('private reason');
  });
});

describe('homeClaimsToCheck', () => {
  it('lists the claims the expense page has waiting for the same person', async () => {
    for (const who of [d.people.sales_team_lead, d.people.general_manager, d.people.accounts]) {
      const all = await walk(who, homeClaimsToCheck);
      const page = await read(who, (c) => listExpenseClaims(c, { entityId: E, view: 'waiting' }));
      if (page.nextCursor === null) expect(all.ids).toEqual(page.items.map((i) => i.id));
      expect(all.ids).not.toContain(d.claims.draft);
      expect(all.ids).not.toContain(twin.claims.others);
    }
    const lead = await walk(d.people.sales_team_lead, homeClaimsToCheck);
    expect(lead.ids).toEqual([d.claims.team]);
    expect(lead.rows[0]).toMatchObject({ amount: '640.00' });
  });
});

describe('homeHeldOrders beside the orders list', () => {
  it('counts what the list shows held', async () => {
    const who = d.people.executive;
    const all = await walk(who, (c, input) => homeHeldOrders(c, input, NOW));
    const list = await read(who, (c) => listSalesOrders(c, { heldForCredit: true, limit: 100 }));
    if (list.nextCursor === null) {
      expect([...all.ids].sort()).toEqual(list.items.map((o) => o.id).sort());
    }
  });
});

describe('HOME_WAITING_READS', () => {
  it('answers every kind by its own name, with the count of its whole list', async () => {
    const readers: Principal[] = Object.values(d.people);
    for (const kind of HOME_WAITING_KINDS) {
      let answered = 0;
      for (const who of readers) {
        try {
          const all = await walk(who, (c, input) => HOME_WAITING_READS[kind](c, input, NOW));
          expect(all.first.kind).toBe(kind);
          expect(all.ids.length, `${kind} for ${who.roleKey}`).toBe(all.first.count);
          expect(new Set(all.ids).size).toBe(all.ids.length);
          answered += 1;
        } catch (e) {
          if ((e as { code?: string }).code !== 'forbidden') throw e;
        }
      }
      expect(answered, kind).toBeGreaterThan(0);
    }
  });
});
