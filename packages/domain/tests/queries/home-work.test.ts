import {
  BUYING_TAB_COUNT_LIMIT,
  newId,
  STAFF_ROLE_KEYS,
  type HomeWaitingDto,
  type HomeWaitingKind,
  type Principal,
  type StaffRoleKey,
} from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  DAY,
  HOUR,
  homeDayClock,
  principalFor,
  removeHomeDay,
  removeHomeWork,
  seedHomeDay,
  seedHomeWork,
  type HomeDayData,
  type HomeWorkData,
  type MigratorTx,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { countExpenseClaims, listExpenseClaims } from '../../src/queries/finance/expense-approval';
import { getMyExpenses } from '../../src/queries/finance/expenses';
import { listPaymentsDue } from '../../src/queries/finance/payments-due';
import { listReconQueue } from '../../src/queries/finance/reconciliation';
import { readTallyWorkCounts } from '../../src/queries/finance/tally-work';
import {
  homeClaimsToPay,
  homeHadStock,
  homeMoneyWork,
  homeWhoToAsk,
} from '../../src/queries/home/accounts';
import { homeJob } from '../../src/queries/home/engineer';
import {
  homeDispatches,
  homeDispatchesToCollect,
  homeDispatchesWithoutEway,
  homePurchaseOrdersLate,
  homePurchaseOrdersToApprove,
} from '../../src/queries/home/goods';
import { homeAttendanceToDecide, homeLeaveAsked, homeRolesOf } from '../../src/queries/home/hr';
import { homeGoodsIn } from '../../src/queries/home/inventory';
import { HOME_WAITING_READS } from '../../src/queries/home/kinds';
import { homePastDue } from '../../src/queries/home/past-due';
import { homePeople } from '../../src/queries/home/people';
import { homeSchedule } from '../../src/queries/home/project-manager';
import { homeLateProjects, homeVisits } from '../../src/queries/home/projects';
import type { HomeCtx } from '../../src/queries/home/waiting';
import { listAttendanceToDecide } from '../../src/queries/hr/attendance-to-decide';
import { readAttendanceDayCounts } from '../../src/queries/hr/attendance';
import { getLeaveScreen } from '../../src/queries/hr/hr';
import { listCountWork } from '../../src/queries/inventory/count-work';
import { listDispatchWork } from '../../src/queries/inventory/dispatch-work';
import { readInventoryHome } from '../../src/queries/inventory/home';
import { readPurchaseOrderReport } from '../../src/queries/inventory/reports';
import { listRunningLow, listStockItems } from '../../src/queries/inventory/stock-lists';
import { listClaimWork } from '../../src/queries/inventory/claim-work';
import { listPurchaseWork, readPurchaseTabs } from '../../src/queries/procurement/purchase-work';
import { readApprovalsQueue } from '../../src/queries/projects/approvals-queue';
import { readProjectBoard } from '../../src/queries/projects/project-board';
import { scheduleBoard, scheduleQueue } from '../../src/queries/projects/schedule-board';
import { listDealerStandings } from '../../src/queries/sales/dealer-standings';
import { listHeldTallySnapshots } from '../../src/queries/tally/connector';

// The homes of the work (docs/runs/phase7/vs-home-work.md): each read by role and by company, over
// the same day made in two companies, with a third that is empty; and each line of the six homes
// beside the list it opens, whose number must be the same for the same person on the same data.

const E = 3;
const OTHER = 2;
const NOW = homeDayClock();
const SHARED = newId();
let d: HomeDayData;
let w: HomeWorkData;
let twin: HomeDayData;
let twinWork: HomeWorkData;
/** A company with no record at all, as one is before its first day. */
const EMPTY = 32_000;

const read = <T>(who: Principal, query: (ctx: HomeCtx) => Promise<T>, entityId = E): Promise<T> =>
  withRequestContext(who, { entityIds: [entityId] }, query);

beforeAll(async () => {
  d = await seedHomeDay(E, NOW, { id: SHARED, role: 'tele_caller_lc' });
  w = await seedHomeWork(d);
  twin = await seedHomeDay(OTHER, NOW, { id: SHARED, role: 'general_manager' });
  twinWork = await seedHomeWork(twin);
});

afterAll(async () => {
  await removeHomeWork(w, d);
  await removeHomeDay(d);
  await removeHomeWork(twinWork, twin);
  await removeHomeDay(twin);
  await closeDb();
});

const ALL = STAFF_ROLE_KEYS;
const STOCK: StaffRoleKey[] = [
  'executive',
  'general_manager',
  'store_manager',
  'inventory_manager',
  'project_manager',
  'accounts',
];
const PROJECTS: StaffRoleKey[] = ['executive', 'general_manager', 'project_manager'];
const TALLY: StaffRoleKey[] = ['executive', 'accounts'];

/** Every read, and the staff roles it answers; every other role, an agent and the workers are refused. */
const READS: Record<
  string,
  { run: (c: HomeCtx) => Promise<unknown>; roles: readonly StaffRoleKey[] }
> = {
  homeGoodsIn: { run: (c) => homeGoodsIn(c, NOW), roles: STOCK },
  ...Object.fromEntries(
    (
      [
        ['dispatches_to_send', [...PROJECTS, 'inventory_manager']],
        ['counts_to_check', ['executive', 'inventory_manager']],
        ['claims_at_supplier', STOCK],
        ['visits_to_book', PROJECTS],
        ['checks_to_sign', [...PROJECTS, 'field_engineer']],
        ['approvals_to_send', [...PROJECTS, 'field_engineer']],
        ['papers_to_file', [...PROJECTS, 'field_engineer']],
        ['tally_records_unmatched', TALLY],
        ['tally_checks_held', TALLY],
        ['claims_to_pay', TALLY],
        ['credit_notes_to_write', TALLY],
        ['money_to_give_back', TALLY],
        ['dealers_over_limit', TALLY],
        ['attendance_to_decide', [...PROJECTS, 'sales_team_lead', 'hr_admin']],
      ] satisfies [HomeWaitingKind, StaffRoleKey[]][]
    ).map(([kind, roles]) => [
      kind,
      { run: (c: HomeCtx) => HOME_WAITING_READS[kind](c, {}, NOW), roles },
    ]),
  ),
  homeSchedule: { run: (c) => homeSchedule(c, {}, NOW), roles: PROJECTS },
  homeWhoToAsk: {
    run: (c) => homeWhoToAsk(c, NOW),
    roles: ['executive', 'general_manager', 'sales_team_lead', 'tele_caller_lc', 'accounts'],
  },
  homeMoneyWork: { run: (c) => homeMoneyWork(c, NOW), roles: TALLY },
  homeLeaveAsked: {
    run: (c) => homeLeaveAsked(c),
    roles: ['executive', 'general_manager', 'sales_team_lead', 'hr_admin'],
  },
  homeRolesOf: {
    run: (c) => homeRolesOf(c, { employeeIds: [d.employees.lead] }),
    roles: [...PROJECTS, 'hr_admin'],
  },
};

describe('who each read answers', () => {
  for (const [name, { run, roles }] of Object.entries(READS)) {
    it(`${name}: ${roles.join(', ')} and nobody else`, async () => {
      for (const role of ALL) {
        const outcome = await read(d.people[role], run).then(
          () => 'answered',
          (e: unknown) => (e as { code?: string }).code ?? String(e),
        );
        expect({ role, outcome }).toEqual({
          role,
          outcome: roles.includes(role) ? 'answered' : 'forbidden',
        });
      }
      for (const agent of ['agent:chief', 'agent:orchestrator', 'system:workers'] as const) {
        await expect(read(principalFor(agent, [E]), run)).rejects.toMatchObject({
          code: 'forbidden',
        });
      }
    });
  }

  it('homeJob: whoever reads the project and the stock of their jobs, the engineer on it above all', async () => {
    const job = (c: HomeCtx) => homeJob(c, { projectId: d.projects.visitToday });
    for (const role of [
      'store_manager',
      'inventory_manager',
      'tele_caller_lc',
      'hr_admin',
    ] as const) {
      await expect(read(d.people[role], job)).rejects.toMatchObject({ code: 'forbidden' });
    }
    await expect(read(principalFor('agent:orchestrator', [E]), job)).rejects.toMatchObject({
      code: 'forbidden',
    });
    // An engineer who is not on it: the project is not there for them.
    const stranger = await createTestPrincipal('field_engineer', [E]);
    await expect(read(stranger, job)).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('one company at a time', () => {
  for (const [name, { run, roles }] of Object.entries(READS)) {
    it(`${name}: no two companies in one read, none without a company, no company of no role`, async () => {
      const role = roles[0];
      if (role === undefined) throw new Error('a read nobody may run');
      const wide = principalFor(role, [E, OTHER]);
      await expect(withRequestContext(wide, {}, run)).rejects.toMatchObject({
        code: 'validation_failed',
      });
      await expect(withRequestContext(principalFor(role, []), {}, run)).rejects.toMatchObject({
        code: 'validation_failed',
      });
      await expect(read(principalFor(role, [E]), run, OTHER)).rejects.toMatchObject({
        code: 'forbidden',
      });
    });
  }

  it('answers an empty company with nothing, not with a failure', async () => {
    const at = (role: StaffRoleKey, run: (c: HomeCtx) => Promise<unknown>) =>
      withRequestContext(principalFor(role, [EMPTY]), {}, run);
    for (const [name, { run, roles }] of Object.entries(READS)) {
      const answer = await at(roles[0] ?? 'executive', run);
      const text = JSON.stringify(answer);
      expect(text, name).not.toMatch(/"(count|visits|customers|clashing|late)":[1-9]/);
      if (name !== 'homeRolesOf' && name !== 'homeLeaveAsked') {
        expect(text, name).toContain(`"entityId":${String(EMPTY)}`);
      }
    }
  });

  it('gives a person of two companies each company’s answer by the role held there', async () => {
    // A Lead Converter in the first company and the General Manager of the second.
    await expect(read(d.both, (c) => homeSchedule(c, {}, NOW))).rejects.toMatchObject({
      code: 'forbidden',
    });
    const theirs = await read(twin.both, (c) => homeSchedule(c, {}, NOW), OTHER);
    expect(theirs).toMatchObject({ entityId: OTHER, visits: 7 });
  });
});

/** Every row of a kind, page after page of one row, two and then fifty, with its count. */
async function walk(who: Principal, kind: HomeWaitingKind, entityId = E) {
  const pages = async (limit: number) => {
    const first = await read(who, (c) => HOME_WAITING_READS[kind](c, { limit }, NOW), entityId);
    const rows = [...first.rows];
    for (let next = first.next; next !== null;) {
      const cursor = next;
      const page: HomeWaitingDto = await read(
        who,
        (c) => HOME_WAITING_READS[kind](c, { limit, cursor }, NOW),
        entityId,
      );
      expect(page.count).toBe(first.count);
      rows.push(...page.rows);
      next = page.next;
    }
    return { count: first.count, at: first.at, rows, ids: rows.map((r) => r.id) };
  };
  const whole = await pages(50);
  // Page by page it is the same list, each row once, and as many as the count says.
  expect((await pages(1)).ids).toEqual(whole.ids);
  expect(new Set(whole.ids).size).toBe(whole.ids.length);
  expect(whole.count).toBe(whole.ids.length);
  expect(whole.at === null).toBe(whole.count === 0);
  return whole;
}

/** Every row of an area's list, page after page: a database other suites used holds more than one. */
async function whole<T>(
  who: Principal,
  page: (
    ctx: HomeCtx,
    at: { cursor?: string },
  ) => Promise<{ rows: readonly T[]; next: string | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  let at: { cursor?: string } = {};
  for (;;) {
    const found = await read(who, (c) => page(c, at));
    rows.push(...found.rows);
    if (found.next === null) return rows;
    at = { cursor: found.next };
  }
}
/** An answer of the areas' own shape: `items` and `nextCursor`. */
const paged = <T>(p: { items: readonly T[]; nextCursor: string | null }) => ({
  rows: p.items,
  next: p.nextCursor,
});
/** The whole list as an answer of one page has it. */
const all = async <T>(
  who: Principal,
  page: Parameters<typeof whole<T>>[1],
): Promise<{ items: T[] }> => ({ items: await whole(who, page) });

/** What a company's fixture holds under a key, for a check that none of it shows in the other. */
const idsOf = (...groups: Record<string, string>[]) => groups.flatMap((g) => Object.values(g));

const at = (ms: number) => new Date(NOW.getTime() + ms).toISOString();
const day = (offset: number) => new Date(NOW.getTime() + offset * DAY).toISOString().slice(0, 10);

describe('goods coming in (Store Manager, Inventory Manager)', () => {
  it('is Buying’s Due in: its count, its rows and its order, a late one said late', async () => {
    for (const role of ['store_manager', 'inventory_manager'] as const) {
      const me = d.people[role];
      const goods = await read(me, (c) => homeGoodsIn(c, NOW));
      const list = await all(me, async (c, at) =>
        paged(await listPurchaseWork(c, { entityId: E, view: 'due', limit: 50, ...at }, NOW)),
      );
      const tabs = await read(me, (c) => readPurchaseTabs(c, { entityId: E }, NOW));
      expect(goods.count).toBe(list.items.length);
      // The tab counts no further than its limit.
      expect(Math.min(goods.count, BUYING_TAB_COUNT_LIMIT)).toBe(tabs.due);
      expect(goods.rows.map((r) => r.id)).toEqual(list.items.slice(0, 10).map((r) => r.id));
      expect(goods.late).toBe(list.items.filter((r) => r.overdue).length);
      const own = new Set(Object.values(w.orders));
      expect(list.items.map((r) => r.id).filter((id) => own.has(id))).toEqual([
        w.orders.late,
        w.orders.today,
        w.orders.soon,
        w.orders.noDay,
      ]);
      // Nine days past its day is late, by the workshop's seven; an approved one was never sent.
      const row = (id: string) => goods.rows.find((r) => r.id === id);
      expect(row(w.orders.late)).toMatchObject({ daysLate: 9, expectedAt: day(-9), moreItems: 1 });
      expect(row(w.orders.today)).toMatchObject({ daysLate: null, expectedAt: day(0) });
      expect(row(w.orders.late)?.firstItem).toBe(`Home day pipe ${d.tag}`);
      // No rate, no amount, under any name.
      expect(JSON.stringify(goods)).not.toMatch(/amount|rate|total|cost/i);
    }
  });

  it('puts what came in at its hour and what is expected today as the whole day', async () => {
    const goods = await read(d.people.store_manager, (c) => homeGoodsIn(c, NOW));
    expect(goods.today.map((m) => [m.opens, m.tone, m.allDay, m.startsAt])).toEqual([
      [w.orders.today, 'to_come', true, new Date(`${day(0)}T00:00:00+05:30`).toISOString()],
      [w.orders.late, 'done', false, at(-80 * 60_000)],
    ]);
    expect(goods.more).toBe(0);
  });
});

describe('goods a payment holds (Store Manager)', () => {
  const milestone = newId();
  const owner = (statement: (tx: MigratorTx) => Promise<unknown>) =>
    asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await statement(tx);
      }),
    );
  /** What a person is told of the goods packed for the customer to collect, on Home and in the list. */
  const told = async (who: Principal) => {
    const waits = await read(who, (c) => homeDispatchesToCollect(c, { limit: 50 }, NOW));
    const list = await all(who, async (c, at) =>
      paged(
        await listDispatchWork(
          c,
          { entityId: E, view: 'to_do', kind: 'ready', limit: 50, ...at },
          NOW,
        ),
      ),
    );
    const id = d.dispatches.collect;
    return {
      held: waits.held,
      reason: waits.rows.find((r) => r.id === id)?.reason,
      holds: list.items.find((r) => r.id === id)?.holds,
      text: JSON.stringify(waits),
    };
  };

  it('are never told as free: whom to ask, and not what it is', async () => {
    const store = d.people.store_manager;
    const free = await told(store);
    expect(free).toMatchObject({ reason: null, holds: [] });
    await owner(
      (
        tx,
      ) => tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                                                 paid_amount, due_rule, state, due_on, created_by)
        values (${milestone}, ${E}, ${d.orders.payLate}, 9, 'part_9', 'Home day part', '4321.00', '0',
                'before_dispatch', 'due', ${day(0)}, ${d.people.executive.id})`,
    );
    try {
      const held = await told(store);
      expect(held).toMatchObject({
        held: (free.held ?? 0) + 1,
        reason: 'accounts_to_clear',
        holds: ['accounts_to_clear'],
      });
      expect(held.text).not.toMatch(/payment|loan|4321|"amount":"/i);
      // Who sends the goods, and who may know of it, is told what it is.
      for (const role of ['inventory_manager', 'accounts'] as const) {
        expect((await told(d.people[role])).reason, role).toBe('payment_milestone_open');
      }
    } finally {
      await owner((tx) => tx`delete from payment_milestones where id = ${milestone}`);
    }
    expect(await told(store)).toEqual(free);
  });
});

describe('dispatches (Store Manager, Inventory Manager)', () => {
  const list = (who: Principal, kind: 'to_pick' | 'ready') =>
    all(who, async (c, at) =>
      paged(await listDispatchWork(c, { entityId: E, view: 'to_do', kind, limit: 50, ...at }, NOW)),
    );

  it('To leave and To pick count what the Dispatch list shows', async () => {
    const me = d.people.inventory_manager;
    const lanes = await read(me, (c) => homeDispatches(c, NOW));
    const ready = await list(me, 'ready');
    expect(lanes.toLeave.marks.length + lanes.toLeave.more).toBe(ready.items.length);
    const figures = await read(me, (c) =>
      readInventoryHome(c, { entityId: E, figures: ['toPick', 'ready'] }, NOW),
    );
    const toPick = await list(me, 'to_pick');
    expect(figures.figures).toMatchObject({
      toPick: toPick.items.length,
      ready: ready.items.length,
    });
    // The longest asked for first, which the main action opens.
    const created = toPick.items.map((i) => Date.parse(i.createdAt));
    expect(created).toEqual([...created].sort((a, b) => a - b));
  });

  it('may leave: exactly those of the list that nothing holds, for whoever sends them', async () => {
    const me = d.people.inventory_manager;
    const mine = await walk(me, 'dispatches_to_send');
    const ready = await list(me, 'ready');
    expect([...mine.ids].sort()).toEqual(
      ready.items
        .filter((i) => i.holds.length === 0)
        .map((i) => i.id)
        .sort(),
    );
    expect(mine.ids).toContain(w.dispatches.free);
    for (const held of [
      d.dispatches.noEway,
      d.dispatches.transferNoEway,
      w.dispatches.forJobReady,
    ]) {
      expect(mine.ids).not.toContain(held);
    }
    expect(mine.rows.find((r) => r.id === w.dispatches.free)).toMatchObject({
      name: `Home day other hub ${d.tag}`,
      mayDecide: true,
    });
    for (const id of idsOf(twin.dispatches, twinWork.dispatches))
      expect(mine.ids).not.toContain(id);
  });

  it('without an e-way bill number: the ones the list holds back for it', async () => {
    const me = d.people.inventory_manager;
    const line = await read(me, (c) => homeDispatchesWithoutEway(c, { limit: 50 }));
    const ready = await list(me, 'ready');
    expect(line.rows.map((r) => r.id).sort()).toEqual(
      ready.items
        .filter((i) => i.holds.includes('eway_bill_required'))
        .map((i) => i.id)
        .sort(),
    );
  });
});

describe('purchase orders and what else the Inventory Manager’s list names', () => {
  it('late and to approve: Buying’s Needs attention of that kind, and the stock report', async () => {
    const me = d.people.inventory_manager;
    const work = (only: 'late' | 'approve') =>
      all(me, async (c, at) =>
        paged(
          await listPurchaseWork(
            c,
            { entityId: E, view: 'attention', only, limit: 50, ...at },
            NOW,
          ),
        ),
      );
    const report = (view: 'overdue' | 'awaiting_approval') =>
      read(me, (c) => readPurchaseOrderReport(c, { entityId: E, view, limit: 100 }, NOW));
    const ids = (rows: readonly { id: string }[]) => rows.map((r) => r.id).sort();
    const late = await read(me, (c) => homePurchaseOrdersLate(c, { limit: 50 }, NOW));
    expect(ids(late.rows)).toEqual(ids((await work('late')).items));
    expect(late.count).toBe((await report('overdue')).rows.length);
    expect(late.rows.map((r) => r.id)).toContain(w.orders.approvedLate);
    const approve = await read(me, (c) => homePurchaseOrdersToApprove(c, { limit: 50 }, NOW));
    expect(ids(approve.rows)).toEqual(ids((await work('approve')).items));
    expect(approve.count).toBe((await report('awaiting_approval')).rows.length);
  });

  it('counts to check: those in review, with how many items differ, and never to a counter', async () => {
    const me = d.people.inventory_manager;
    const mine = await walk(me, 'counts_to_check');
    const list = await all(me, async (c, at) =>
      paged(
        await listCountWork(c, { entityId: E, view: 'open', state: 'review', limit: 50, ...at }),
      ),
    );
    expect([...mine.ids].sort()).toEqual(list.items.map((i) => i.id).sort());
    expect(mine.rows.find((r) => r.id === w.counts.review)).toMatchObject({
      name: `Home day hub ${d.tag}`,
      differ: 1,
      at: at(-2 * HOUR),
    });
    expect(mine.ids).not.toContain(w.counts.counting);
    await expect(
      read(d.people.store_manager, (c) => HOME_WAITING_READS.counts_to_check(c, {}, NOW)),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('how far a count is: two numbers to the one who counts, not what the records expect', async () => {
    const list = await all(d.people.store_manager, async (c, at) =>
      paged(await listCountWork(c, { entityId: E, view: 'open', limit: 50, ...at })),
    );
    const mine = list.items.find((i) => i.id === w.counts.counting);
    expect(mine?.progress).toEqual({ itemsInBins: 3, toCount: 2, recountOpen: 0 });
    expect(JSON.stringify(mine)).not.toMatch(/expected|variance|differ/i);
  });

  it('warranty claims at the supplier, and what does not move: the rows of their lists', async () => {
    const me = d.people.inventory_manager;
    const mine = await walk(me, 'claims_at_supplier');
    const list = await all(me, async (c, at) =>
      paged(await listClaimWork(c, { entityId: E, view: 'with_vendor', limit: 50, ...at })),
    );
    expect([...mine.ids].sort()).toEqual(list.items.map((i) => i.id).sort());
    expect(mine.ids).toContain(w.claims.atSupplier);
    expect(mine.rows.find((r) => r.id === w.claims.atSupplier)).toMatchObject({
      name: `Home vendor ${d.tag}`,
      at: at(-12 * DAY),
    });
    const { figures } = await read(me, (c) =>
      readInventoryHome(c, { entityId: E, figures: ['noMovement', 'supplierClaims'] }, NOW),
    );
    expect(figures.supplierClaims).toBe(mine.count);
    const still = await all(me, async (c, at) =>
      paged(await listStockItems(c, { entityId: E, only: 'no_movement', limit: 50, ...at }, NOW)),
    );
    expect(figures.noMovement).toBe(still.items.length);
  });

  it('running low: one read, whose count is its rows; a counter is not told of a hub being counted', async () => {
    const low = (role: StaffRoleKey) =>
      read(d.people[role], (c) => listRunningLow(c, { entityId: E, limit: 100 }, NOW));
    const manager = await low('inventory_manager');
    expect(manager.count).toBe(manager.items.length);
    const cable = manager.items.find((i) => i.itemId === w.items.low);
    expect(cable?.lowAt).toEqual([
      expect.objectContaining({ free: '12.000', reorderLevel: '20.000' }),
    ]);
    expect(manager.items.map((i) => i.itemId)).toContain(d.item);
    expect(manager.items.map((i) => i.itemId)).not.toContain(w.items.plenty);
    const counter = await low('store_manager');
    expect(counter.count).toBe(counter.items.length);
    expect(counter.items.map((i) => i.itemId)).toContain(w.items.low);
    expect(counter.items.map((i) => i.itemId)).not.toContain(d.item);
    // Home shows the first three of the same list.
    const line = await read(d.people.store_manager, (c) =>
      listRunningLow(c, { entityId: E, limit: 3 }, NOW),
    );
    expect(line.count).toBe(counter.count);
    expect(line.items.map((i) => i.itemId)).toEqual(counter.items.slice(0, 3).map((i) => i.itemId));
  });
});

describe('the Project Manager’s day', () => {
  const me = () => d.people.project_manager;

  it('has the visits and the clashes of the schedule, a lane for each person', async () => {
    for (const which of ['today', 'tomorrow'] as const) {
      const mine = await read(me(), (c) => homeSchedule(c, { day: which }, NOW));
      const board = await read(me(), (c) =>
        scheduleBoard(c, { entityId: E, firstDay: mine.day, days: 1 }, NOW),
      );
      expect(mine.day).toBe(day(which === 'today' ? 0 : 1));
      expect(mine.visits).toBe(board.slots.length);
      // The schedule's band: the clashes that somebody can still do something about.
      const open = board.slots.filter(
        (s) => s.conflicts.length > 0 && s.state !== 'done' && new Date(s.endsAt) > NOW,
      );
      expect(mine.clashing).toBe(open.length);
      expect(mine.clashing).toBe(which === 'today' ? 3 : 2);
      expect(mine.moreLanes).toBe(0);
    }
    const today = await read(me(), (c) => homeSchedule(c, {}, NOW));
    const lane = today.lanes.find((l) => l.person.id === d.people.field_engineer.id);
    expect(lane?.visits.map((v) => [v.id, v.clashes])).toEqual([
      [d.visits.done, false],
      [d.visits.toCome, true],
      [w.visits.clash, true],
      [d.visits.proposed, true],
    ]);
    expect(lane?.visits[1]).toMatchObject({
      projectId: d.projects.visitToday,
      name: `Home farmer ${d.tag}`,
      place: `Village ${d.tag}`,
      step: { key: 'installation' },
    });
    // Each names the other visits it clashes with, as the board has them for that very person.
    const todayBoard = await read(me(), (c) =>
      scheduleBoard(c, { entityId: E, firstDay: today.day, days: 1 }, NOW),
    );
    for (const { person, visits } of today.lanes) {
      for (const v of visits) {
        const slot = todayBoard.slots.find((s) => s.id === v.id);
        const theirs = (slot?.conflicts ?? []).filter((c) => c.personId === person.id);
        const open = v.state === 'done' ? [] : theirs;
        expect(v.clashes).toBe(open.length > 0);
        expect([...v.clashesWith].sort()).toEqual(
          [...new Set(open.flatMap((c) => c.slotId ?? []))].sort(),
        );
      }
    }
    const pair = lane?.visits.find((v) => v.id === d.visits.toCome);
    expect(pair?.clashesWith).toContain(w.visits.clash);
    const other = today.lanes.find((l) => l.person.id === d.otherEngineer.id);
    expect(other?.visits.map((v) => [v.id, v.clashes])).toEqual([
      [d.visits.missed, true],
      [w.visits.single, true],
      [w.visits.doneClash, false],
    ]);
    const tomorrow = await read(me(), (c) => homeSchedule(c, { day: 'tomorrow' }, NOW));
    const away = tomorrow.lanes.find((l) => l.person.id === d.otherEngineer.id);
    expect(away?.away).toEqual([{ startsAt: at(DAY - 2 * HOUR), endsAt: at(DAY + 6 * HOUR) }]);
    // The crew's visit stands in the lane of each of its people.
    expect(away?.visits.map((v) => v.id)).toContain(d.visits.crewTomorrow);
    // Of the crew only the one who is away has the clash.
    const crewmate = tomorrow.lanes.find((l) => l.person.id === d.people.field_engineer.id);
    const crewVisit = (l: typeof away) => l?.visits.find((v) => v.id === d.visits.crewTomorrow);
    expect(crewVisit(away)?.clashes).toBe(true);
    expect(crewVisit(crewmate)).toMatchObject({ clashes: false, clashesWith: [] });
    expect(JSON.stringify(tomorrow)).not.toMatch(/private|other"|"leave|kind/i);
  });

  it('says of a visit whose person can go on none why, and only of that person', async () => {
    const engineer = d.people.field_engineer.id;
    const goneOf = async () => {
      const { lanes } = await read(me(), (c) => homeSchedule(c, { day: 'tomorrow' }, NOW));
      return Object.fromEntries(
        lanes.map((l) => [
          l.person.id === engineer ? 'engineer' : 'other',
          l.visits.find((v) => v.id === d.visits.crewTomorrow)?.gone,
        ]),
      );
    };
    const status = (to: string) =>
      asMigrator((m) => m`update users set status = ${to} where id = ${engineer}`);
    expect(await goneOf()).toEqual({ engineer: null, other: null });
    await status('suspended');
    try {
      expect(await goneOf()).toEqual({ engineer: 'no_sign_in', other: null });
    } finally {
      await status('active');
    }
  });

  it('leaves out of the General Manager’s count the times kept and not confirmed', async () => {
    // The finding the report names: `homeVisits()` counts confirmed and done visits alone.
    const visits = await read(me(), (c) => homeVisits(c, NOW));
    const schedule = await read(me(), (c) => homeSchedule(c, {}, NOW));
    const kept = schedule.lanes.flatMap((l) => l.visits).filter((v) => v.state === 'proposed');
    expect(visits.done + visits.toCome + visits.late + kept.length).toBe(schedule.visits);
    expect(kept).toHaveLength(1);
  });

  it('no visit booked: the schedule’s queue', async () => {
    const mine = await walk(me(), 'visits_to_book');
    const queue = await read(me(), (c) => scheduleQueue(c, { entityId: E }, NOW));
    expect(mine.ids).toEqual(queue.items.map((i) => i.projectId));
    expect(mine.ids).toContain(w.projects.noVisit);
    expect(mine.ids).not.toContain(d.projects.visitToday);
    expect(mine.rows.find((r) => r.id === w.projects.noVisit)).toMatchObject({
      projectId: w.projects.noVisit,
      name: `Home farmer ${d.tag}`,
      step: { key: 'installation' },
      at: at(-4 * DAY),
    });
  });

  it.each([
    ['checks_to_sign', 'check', () => [w.checks.toSign], () => [w.checks.own, w.checks.stepDone]],
    ['approvals_to_send', 'approval', () => [w.gates.returned], () => [w.gates.sent]],
    ['papers_to_file', 'paper', () => [w.papers.plain, w.papers.sensitive], () => [w.papers.filed]],
  ] as const)('%s: what Papers and approvals has for them to do', async (kind, group, has, not) => {
    const mine = await walk(me(), kind);
    const list = await read(me(), (c) =>
      readApprovalsQueue(c, { entityId: E, side: 'todo', group, limit: 50 }),
    );
    expect(mine.count).toBe(list.counts.todo);
    expect(mine.ids).toEqual(list.rows.map((r) => r.id));
    for (const id of has()) expect(mine.ids).toContain(id);
    for (const id of not()) expect(mine.ids).not.toContain(id);
    for (const id of idsOf(twinWork.checks, twinWork.gates, twinWork.papers)) {
      expect(mine.ids).not.toContain(id);
    }
    for (const r of mine.rows) expect(r).toMatchObject({ mayDecide: true });
  });

  it('never gives a check to whoever filled it in, whatever they may sign', async () => {
    const own = await read(me(), (c) =>
      readApprovalsQueue(c, { entityId: E, side: 'waiting', group: 'check', limit: 50 }),
    );
    expect(own.rows.map((r) => r.id)).toContain(w.checks.own);
    const manager = await walk(d.people.general_manager, 'checks_to_sign');
    expect(manager.ids).toEqual(expect.arrayContaining([w.checks.own, w.checks.toSign]));
  });

  it('late projects are those the project lists call late', async () => {
    const mine = await read(me(), (c) => homeLateProjects(c, { limit: 50 }, NOW));
    const board = await read(me(), (c) =>
      readProjectBoard(c, { entityId: E, view: 'attention', limit: 100 }, NOW),
    );
    const late = board.rows.filter((r) => r.late).map((r) => r.id);
    expect(mine.rows.map((r) => r.id).sort()).toEqual([...late].sort());
    expect(mine.count).toBeLessThan(board.counts.attention);
  });

  it('the subsidy by stage: each bar is the list of its stage', async () => {
    const { lanes } = await read(me(), (c) =>
      readProjectBoard(c, { entityId: E, view: 'steps' }, NOW),
    );
    const stage = lanes.find((l) => l.flow === 'surya_ghar' && l.key === 'feasibility');
    const list = await read(me(), (c) =>
      readProjectBoard(
        c,
        { entityId: E, view: 'going', flow: 'surya_ghar', step: 'feasibility', limit: 100 },
        NOW,
      ),
    );
    expect(stage?.count).toBe(list.rows.length);
    expect(list.rows.map((r) => r.id)).toEqual(
      expect.arrayContaining(Object.values(w.applications).length === 3 ? [w.projects.sent] : []),
    );
  });
});

describe('the Field Engineer’s job', () => {
  it('has the goods that left for it, without a value, and its step’s checklist', async () => {
    const job = await read(d.people.field_engineer, (c) =>
      homeJob(c, { projectId: d.projects.visitToday }),
    );
    expect(job.goods).toEqual([
      expect.objectContaining({
        state: 'in_transit',
        departedAt: at(-20 * HOUR),
        deliveredAt: null,
      }),
    ]);
    expect(job.check).toEqual({
      step: { key: 'installation', title: null },
      points: 2,
      sent: 'submitted',
    });
    expect(JSON.stringify(job)).not.toMatch(/value|amount|cost/i);
    const other = await read(d.people.field_engineer, (c) =>
      homeJob(c, { projectId: d.projects.stepDone }),
    );
    expect(other).toMatchObject({ goods: [], check: { points: 2, sent: null } });
  });

  it('finds no job of another company', async () => {
    await expect(
      read(d.people.field_engineer, (c) => homeJob(c, { projectId: twin.projects.visitToday })),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('own claims to be paid: the sum beside the list of their own', async () => {
    const mine = await read(d.people.field_engineer, (c) => getMyExpenses(c));
    expect(mine.toPay.claims).toBe(mine.claims.filter((x) => x.state === 'approved').length);
  });
});

describe('Accounts', () => {
  const me = () => d.people.accounts;

  it('has a month-end stock to ask for once the company had stock or a record of Tally', async () => {
    const dated = (days: number) =>
      asMigrator(
        (m) =>
          m`update tally_vouchers set voucher_date = ${day(-days)} where id = ${w.vouchers.receipt}`,
      );
    await dated(40);
    try {
      expect(await read(me(), (c) => homeHadStock(c, NOW))).toBe(true);
    } finally {
      await dated(0);
    }
    const first = principalFor('accounts', [EMPTY]);
    const had = (who: Principal) =>
      withRequestContext(who, {}, (c: HomeCtx) => homeHadStock(c, NOW));
    expect(await had(first)).toBe(false);
    // Nothing found by one who does not read the stock is not nothing there.
    const blind = {
      ...first,
      permissions: first.permissions.filter((g) => g.key !== 'inventory.stock.read'),
    };
    expect(await had(blind)).toBe(true);
  });

  it('records of Tally with no order: the page that matches them, a purchase without its amount', async () => {
    const mine = await walk(me(), 'tally_records_unmatched');
    const list = await all(me(), async (c, at) =>
      paged(await listReconQueue(c, { entityId: E, limit: 50, ...at })),
    );
    const counts = await read(me(), (c) => readTallyWorkCounts(c, { entityId: E }, NOW));
    expect([...mine.ids].sort()).toEqual(list.items.map((i) => i.voucherId).sort());
    expect(mine.count).toBe(counts.toMatch);
    const v = w.vouchers;
    expect(mine.ids).toEqual(
      expect.arrayContaining([v.receipt, v.sale, v.credit, v.gone, v.purchase]),
    );
    expect(mine.ids).not.toContain(v.linked);
    const amounts = new Map(mine.rows.map((r) => [r.id, r.amount]));
    expect(amounts.get(v.receipt)).toBe('1000.50');
    expect(amounts.get(v.purchase)).toBeNull();
    expect(amounts.get(v.sale)).toBeNull();
    expect(JSON.stringify(mine)).not.toContain('88888');
  });

  it('checks held back: Daily check', async () => {
    const mine = await walk(me(), 'tally_checks_held');
    const list = await read(me(), (c) => listHeldTallySnapshots(c));
    const counts = await read(me(), (c) => readTallyWorkCounts(c, { entityId: E }, NOW));
    expect(mine.ids).toEqual(list.map((s) => s.snapshotId));
    expect(mine.count).toBe(counts.heldChecks);
    expect(mine.rows.find((r) => r.id === w.snapshots.held)).toMatchObject({ missing: 3 });
  });

  it('claims to check and to pay: their tabs, each with its sum', async () => {
    const sums = await read(me(), (c) => homeMoneyWork(c, NOW));
    const tabs = await read(me(), (c) => countExpenseClaims(c, { entityId: E }));
    const tab = async (view: 'waiting' | 'approved') => {
      const list = await read(me(), (c) =>
        listExpenseClaims(c, { entityId: E, view, cursor: null }),
      );
      expect(list.nextCursor).toBeNull();
      return list.items;
    };
    const check = await walk(me(), 'claims_to_check');
    const pay = await walk(me(), 'claims_to_pay');
    const waiting = await tab('waiting');
    const approved = await tab('approved');
    expect([...check.ids].sort()).toEqual(waiting.map((i) => i.id).sort());
    expect([...pay.ids].sort()).toEqual(approved.map((i) => i.id).sort());
    expect(sums.claimsToCheck).toEqual({ count: check.count, total: tabs.waiting.total });
    expect(sums.claimsToPay).toEqual({ count: pay.count, total: tabs.toPay.total });
    const paise = (rows: readonly { total: string }[]) =>
      rows.reduce((n, r) => n + Math.round(Number(r.total) * 100), 0);
    expect(Math.round(Number(sums.claimsToPay.total) * 100)).toBe(paise(approved));
    expect(Math.round(Number(sums.claimsToCheck.total) * 100)).toBe(paise(waiting));
    expect(pay.ids).toEqual(expect.arrayContaining([w.toPay.first, w.toPay.second]));
    expect(pay.ids).not.toContain(w.toPay.paid);
    expect(pay.rows.find((r) => r.id === w.toPay.first)).toMatchObject({
      amount: '860.50',
      at: at(-3 * DAY),
      name: `Home at work ${d.tag}`,
    });
    // Who approves claims and pays none is refused, not shown an empty line.
    await expect(read(d.people.project_manager, (c) => homeClaimsToPay(c))).rejects.toMatchObject({
      code: 'forbidden',
    });
  });

  it('adds up receipts alone, and counts the reminders of today in India', async () => {
    const sums = await read(me(), (c) => homeMoneyWork(c, NOW));
    const list = await all(me(), async (c, at) =>
      paged(await listReconQueue(c, { entityId: E, limit: 50, ...at })),
    );
    const receipts = list.items.filter((i) => i.type === 'receipt' && i.state === 'unlinked');
    expect(sums.receiptsUnmatched).toEqual({
      count: receipts.length,
      total: receipts.reduce((n, r) => n + Number(r.amount), 0).toFixed(2),
    });
    expect(sums.reminders).toEqual({ count: 1, from: at(-HOUR), to: at(-HOUR) });
  });

  it('who to ask first: the first of Payments due as far as they are late', async () => {
    for (const role of ['accounts', 'executive', 'sales_team_lead', 'tele_caller_lc'] as const) {
      const who = d.people[role];
      const mine = await read(who, (c) => homeWhoToAsk(c, NOW));
      const list = await read(who, (c) =>
        listPaymentsDue(c, { entityId: E, view: 'all', sort: 'oldest' }, NOW),
      );
      const { items } = await all(who, async (c, at) =>
        paged(await listPaymentsDue(c, { entityId: E, view: 'all', sort: 'oldest', ...at }, NOW)),
      );
      const late = items.filter((i) => i.daysLate > 0);
      expect(mine.rows.map((r) => r.accountId)).toEqual(late.slice(0, 5).map((i) => i.accountId));
      expect(mine.customers).toBe(list.late.customers);
      expect(mine.customers).toBe(late.length);
      // Money to come in says the same number and the same sum.
      const past = await read(who, (c) => homePastDue(c, {}, NOW));
      expect(past.count).toBe(mine.customers);
      expect(past.amount).toBe(mine.pastDue);
    }
    // A Lead Converter's are the customers of their own orders: here the one who is late.
    const lc = d.people.tele_caller_lc;
    const mine = await read(lc, (c) => homeWhoToAsk(c, NOW));
    expect(mine).toMatchObject({ customers: 1, pastDue: '115000.25' });
    expect(mine.rows).toHaveLength(1);
    expect(mine.rows[0]).toMatchObject({
      accountId: d.accounts.farmer,
      name: `Home farmer ${d.tag}`,
      daysLate: 5,
      lastReminderOn: day(0),
    });
    // All they owe, the part due in three days included, as the page it opens says.
    expect(Number(mine.rows[0]?.owed)).toBeCloseTo(115000.25 + 115500 + 1000.25, 2);
    // Somebody who owes and is not late yet is on that page, and is not to be asked.
    const due = await all(me(), async (c, at) =>
      paged(await listPaymentsDue(c, { entityId: E, view: 'all', sort: 'oldest', ...at }, NOW)),
    );
    const early = due.items.find((i) => i.accountId === w.customer.account);
    expect(early).toMatchObject({ daysLate: 0, owed: '700.00' });
    const asked = await read(me(), (c) => homeWhoToAsk(c, NOW));
    for (const r of asked.rows) expect(r.daysLate).toBeGreaterThan(0);
    expect(asked.customers).toBe(due.items.filter((i) => i.daysLate > 0).length);
  });

  it('dealers over their limit: as Dealer credit judges each, the furthest over first', async () => {
    const mine = await walk(me(), 'dealers_over_limit');
    const list = await read(me(), (c) =>
      listDealerStandings(c, { entityId: E, view: 'attention', limit: 100 }, NOW),
    );
    const standings = await all(me(), async (c, at) =>
      paged(
        await listDealerStandings(c, { entityId: E, view: 'attention', limit: 50, ...at }, NOW),
      ),
    );
    const over = standings.items.filter((i) => i.reasons.includes('over_limit'));
    expect(mine.ids).toEqual(over.map((i) => i.accountId));
    expect(mine.ids).toContain(d.accounts.dealer);
    expect(mine.ids).not.toContain(d.accounts.dealerFine);
    // The area's tab also holds who has no limit or is late: the line's number is not the tab's.
    expect(list.counts.attention).toBeGreaterThan(mine.count);
    expect(mine.rows.find((r) => r.id === d.accounts.dealer)).toMatchObject({
      name: `Home dealer ${d.tag}`,
      creditLimit: '50000.00',
      amount: '100000.00',
      overBy: '50000.00',
    });
    for (const id of idsOf(twin.accounts)) expect(mine.ids).not.toContain(id);
  });
});

describe('HR', () => {
  const me = () => d.people.hr_admin;

  it('leave to decide: the page that decides it, with what is left and who else is away', async () => {
    const mine = await read(me(), (c) => homeLeaveAsked(c, { limit: 50 }));
    const { toDecide } = await read(me(), (c) => getLeaveScreen(c));
    expect(mine.waiting.rows.map((r) => r.id).sort()).toEqual(toDecide.map((r) => r.id).sort());
    expect(mine.waiting.count).toBe(toDecide.length);
    const page = new Map(toDecide.map((r) => [r.id, r]));
    for (const b of mine.beside) {
      const row = page.get(b.id);
      expect(b).toEqual({
        id: b.id,
        days: row?.days,
        left: row?.balance,
        away: { count: row?.othersAway.count, names: row?.othersAway.names.slice(0, 3) },
      });
    }
    expect(mine.beside.find((b) => b.id === d.leaves.asked)).toEqual({
      id: d.leaves.asked,
      days: 3,
      left: 6,
      away: { count: 1, names: [`Home on leave ${d.tag}`] },
    });
    // Neither why nor which kind of leave, anywhere.
    expect(JSON.stringify(mine)).not.toMatch(/private|Home leave/i);
    // The team lead weighs only what they may see of others: not that person's leave.
    const lead = await read(d.people.sales_team_lead, (c) => homeLeaveAsked(c));
    expect(lead.beside).toEqual([
      { id: d.leaves.asked, days: 3, left: 6, away: { count: 0, names: [] } },
    ]);
  });

  it('check-ins and corrections: one queue, one count, as Attendance has it', async () => {
    const mine = await read(me(), (c) => homeAttendanceToDecide(c, { limit: 50 }));
    const list = await read(me(), (c) => listAttendanceToDecide(c, { entityId: E, limit: 100 }));
    expect(mine.rows.map((r) => r.id)).toEqual(list.rows.map((r) => r.id));
    expect(mine.count).toBe(list.counts.checkIns + list.counts.corrections);
    expect(mine).toMatchObject(list.counts);
    expect(mine.rows.find((r) => r.id === w.checkIns.review)).toMatchObject({
      decision: 'check_in',
      name: `Home no shift ${d.tag}`,
      from: day(-2),
    });
    expect(mine.rows.find((r) => r.id === w.corrections.asked)).toMatchObject({
      decision: 'correction',
      from: day(-3),
    });
    for (const id of [w.checkIns.fine, w.corrections.decided]) {
      expect(mine.rows.map((r) => r.id)).not.toContain(id);
    }
    expect(JSON.stringify(mine)).not.toContain('private');
    // The Project Manager reads the attendance and decides only for people they manage: none here.
    const pm = await read(d.people.project_manager, (c) => homeAttendanceToDecide(c));
    expect(pm).toMatchObject({ count: 0, at: null, rows: [] });
    expect((await walk(me(), 'attendance_to_decide')).ids).toEqual(list.rows.map((r) => r.id));
  });

  it('the day’s people beside Attendance’s own counts of the day', async () => {
    const mine = await read(me(), (c) => homePeople(c, {}, NOW));
    const { people, byPresence } = await read(me(), (c) =>
      readAttendanceDayCounts(c, { entityId: E, date: day(0) }, NOW),
    );
    expect(mine.total).toBe(people);
    expect(mine.atWork + mine.goneHome).toBe(byPresence.in + byPresence.late + byPresence.waiting);
    // Who is on leave, off, due later, without a shift or missing is the same on both, by day.
    expect({
      notIn: mine.notIn.count,
      onLeave: mine.onLeave,
      dayOff: mine.dayOff,
      startsLater: mine.startsLater,
      noShift: mine.noShift,
    }).toEqual({
      notIn: byPresence.not_in,
      onLeave: byPresence.away,
      dayOff: byPresence.day_off,
      startsLater: byPresence.later,
      noShift: byPresence.no_shift,
    });
  });

  it('names the role of whoever is not in and signs in, and of nobody in another company', async () => {
    const roles = await read(me(), (c) =>
      homeRolesOf(c, { employeeIds: [d.employees.lead, d.employees.notIn, twin.employees.lead] }),
    );
    expect(roles).toEqual([{ employeeId: d.employees.lead, roleKey: 'sales_team_lead' }]);
    // One who signs in for another company alone is no person without a sign-in.
    const move = (entityId: number) =>
      asMigrator(
        (m) => m`update user_entity_roles set entity_id = ${entityId} where id = ${w.roles.lead}`,
      );
    await move(1);
    try {
      expect(await read(me(), (c) => homeRolesOf(c, { employeeIds: [d.employees.lead] }))).toEqual([
        { employeeId: d.employees.lead, roleKey: null },
      ]);
    } finally {
      await move(E);
    }
  });
});

describe('on the read-only pool', () => {
  it('answers there as on the first', async () => {
    for (const [name, { run, roles }] of Object.entries(READS)) {
      const who = d.people[roles.at(-1) ?? 'executive'];
      const first = await read(who, run);
      const reader = await withRequestContext(who, { entityIds: [E] }, run, { reader: true });
      expect(reader, name).toEqual(first);
    }
  });
});
