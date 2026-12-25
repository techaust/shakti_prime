// The buying lists (vs-buying, docs/runs/phase7/vs-buying.md, B1 to B5) on real Postgres: purchase
// orders as work, what they come to, what came in on one, and the vendors with what is open. The
// hub, bins, items, vendors and GST rates are this file's own (tagged). Values are test data.
import {
  newId,
  PURCHASE_WORK_ADDRESSES,
  type ListPurchaseWorkInput,
  type Principal,
  type PurchaseWorkPageDto,
  type StaffRoleKey,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  grantsForRole,
  principalFor,
  ROLE_SEED,
  withoutContext,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { executeQuery } from '../../src/command/execute';
import { runCommand } from '../../src/command/run-command';
import {
  approvePurchaseOrder,
  createPurchaseOrder,
  sendPurchaseOrder,
  updatePurchaseOrder,
} from '../../src/commands/procurement/orders';
import { postGoodsReceipt, reverseGoodsReceipt } from '../../src/commands/procurement/receipts';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { getPurchaseOrder } from '../../src/queries/procurement/order-queries';
import { readPurchaseArrivals } from '../../src/queries/procurement/purchase-arrivals';
import {
  listPurchaseWork,
  purchaseWorkOpensOn,
  readPurchaseTabs,
} from '../../src/queries/procurement/purchase-work';
import { readPurchaseOrderWorth } from '../../src/queries/procurement/purchase-worth';
import { listVendorWork, readVendorTabs } from '../../src/queries/procurement/vendor-work';
import { intersectGrants, type EntityGrants } from '../../src/auth/resolve-principal';
import { WORKSHOP_DEFAULTS } from '../../src/workshop-defaults';
import { orderSeen, receivedSeen } from '../fixtures/seen';
import { stockFixture, type StockFixture } from '../stock/stock-fixture';
import { asShownNow } from '../shown-now';

const NOW = new Date();
/** The day `days` after today in India. */
const dayFrom = (days: number): string =>
  istCalendarDate(new Date(NOW.getTime() + days * 24 * 3600 * 1000));

let f: StockFixture;
let manager: Principal; // Inventory Manager of every company
let checker: Principal; // a second one
let executive: Principal;
let gm: Principal; // General Manager of companies 1 and 2: no rate, writes no order
let accounts: Principal; // reads rates, writes no order
/** Three vendors: the one most orders go to, one of another town, and one with nothing. */
let vendor: string;
let other: string;
let quiet: string;
let plain: string; // an item with a name of its own
let hubTwo: string;

interface Seeded {
  id: string;
  poNo: string;
}
/** The orders this file reads, by a name of their own. */
const po: Record<string, Seeded> = {};

interface Spec {
  company?: number;
  state: string;
  vendor?: string;
  hub?: string;
  /** Days from today it is expected on; none when left out. */
  due?: number;
  /** Hours ago it was made, approved and last moved. */
  age?: number;
  reorder?: boolean;
  /** Each line's item and its rate per unit, null when it has none. */
  lines?: [string, string | null][];
}

let serial = 0;
async function order(name: string, spec: Spec): Promise<void> {
  serial += 1;
  const id = newId();
  const poNo = `BW-${f.tag}-${String(serial).padStart(3, '0')}`;
  const approved = !['draft', 'cancelled'].includes(spec.state);
  const sent = ['sent', 'partially_received', 'received', 'closed'].includes(spec.state);
  const at = new Date(NOW.getTime() - (spec.age ?? 1) * 3600 * 1000);
  const drafter = spec.reorder === true ? executive.id : manager.id;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`
        insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id, state,
          state_changed_at, source, expected_at, drafted_by, approved_by, approved_at, sent_at,
          sent_via, cancel_reason, vendor_state_code, place_of_supply_state_code, created_at,
          created_by)
        values (${id}, ${spec.company ?? 1}, ${poNo}, ${spec.vendor ?? vendor}, ${spec.hub ?? f.hub},
          ${spec.state}, ${at}, ${spec.reorder === true ? 'reorder' : 'manual'},
          ${spec.due === undefined ? null : dayFrom(spec.due)}, ${drafter},
          ${approved ? checker.id : null}, ${approved ? at : null}, ${sent ? at : null},
          ${sent ? 'by_hand' : null}, ${spec.state === 'cancelled' ? 'Not needed' : null},
          '08', '08', ${at}, ${drafter})`;
      for (const [i, [item, rate]] of (spec.lines ?? [[f.cable, '100']]).entries()) {
        const line = newId();
        await tx`
          insert into po_lines (id, po_id, entity_id, line_no, item_id, qty, purchase_unit,
            unit_factor, hsn, tax_rate_id, tax_rate_pct, created_by)
          select ${line}, ${id}, ${spec.company ?? 1}, ${i + 1}, ${item}, 10, 'nos', 1, '8544',
                 t.id, t.rate_pct, ${manager.id}
            from tax_rates t where t.item_id = ${item} limit 1`;
        if (rate !== null) {
          await tx`
            insert into po_line_rates (po_line_id, entity_id, unit_rate, amount, created_by)
            values (${line}, ${spec.company ?? 1}, ${rate}, ${`${String(Number(rate) * 10)}.00`},
                    ${manager.id})`;
        }
      }
    }),
  );
  po[name] = { id, poNo };
}

/** Puts orders in a state from outside the app, past the guard of their moves. */
async function put(state: string, ...ids: (string | undefined)[]): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update purchase_orders set state = ${state},
                      cancel_reason = ${state === 'cancelled' ? 'Test' : null},
                      close_reason = ${state === 'closed' ? 'Test' : null}
                where id = any(${ids.filter((id) => id !== undefined)}::uuid[])`;
    }),
  );
}

beforeAll(async () => {
  manager = await createTestPrincipal('inventory_manager');
  checker = await createTestPrincipal('inventory_manager');
  executive = await createTestPrincipal('executive');
  gm = await createTestPrincipal('general_manager', [1, 2]);
  accounts = await createTestPrincipal('accounts', [1, 2]);
  f = await stockFixture(manager.id);
  hubTwo = f.otherHub;
  vendor = newId();
  other = newId();
  quiet = newId();
  plain = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`
        insert into vendors (id, name, state_code, kind, lead_time_days, address_json, is_active, created_by)
        values (${vendor}, ${`Alpha ${f.tag}`}, '08', 'supplier', 3, ${tx.json({ city: `Jodhpur ${f.tag}` })}, true, ${manager.id}),
               (${other}, ${`Beta ${f.tag}`}, '08', 'supplier', null, '{}', true, ${manager.id}),
               (${quiet}, ${`Gamma ${f.tag}`}, '08', 'contractor', null, '{}', true, ${manager.id})`;
      // The second person is written first: the first is the one of the lowest place.
      await tx`
        insert into vendor_contacts (id, vendor_id, name, role, phone_e164, position, created_by)
        values (${newId()}, ${vendor}, 'Second person', null, null, 2, ${manager.id}),
               (${newId()}, ${vendor}, 'First person', 'Dispatch', '+919800000001', 1, ${manager.id})`;
      await tx`
        insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, is_active)
        values (${plain}, ${`BWP-${f.tag}`}, ${`Zeta clamp ${f.tag}`}, 'other', '8544', 'nos', false, true)`;
      await tx`
        insert into tax_rates (id, item_id, rate_pct, effective_from)
        values (${newId()}, ${f.cable}, 18, '2020-01-01'), (${newId()}, ${f.pump}, 18, '2020-01-01'),
               (${newId()}, ${plain}, 18, '2020-01-01')`;
      await tx`
        insert into item_vendors (id, item_id, vendor_id, is_preferred, created_by)
        values (${newId()}, ${f.cable}, ${vendor}, true, ${manager.id}),
               (${newId()}, ${plain}, ${vendor}, true, ${manager.id}),
               (${newId()}, ${f.pump}, ${other}, true, ${manager.id})`;
    }),
  );
  await order('lateLong', { state: 'sent', due: -19 });
  await order('lateShort', {
    state: 'partially_received',
    due: -9,
    vendor: other,
    lines: [[f.pump, '900']],
  });
  await order('approveOld', {
    state: 'draft',
    age: 50,
    lines: [
      [f.cable, '100'],
      [plain, '7'],
      [f.pump, '3'],
    ],
  });
  await order('approveNew', { state: 'draft', age: 2, hub: hubTwo });
  await order('noRate', {
    state: 'draft',
    age: 30,
    lines: [
      [f.cable, '100'],
      [plain, null],
    ],
  });
  await order('reorder', { state: 'draft', age: 40, reorder: true, lines: [[plain, null]] });
  await order('toSend', { state: 'approved', due: 6, age: 9 });
  await order('toSendLate', { state: 'approved', due: -12, age: 8 });
  await order('onItsWay', { state: 'sent', due: 3 });
  await order('noDay', { state: 'sent' });
  await order('received', { state: 'received', due: -30, age: 20 });
  await order('closed', { state: 'closed', age: 10 });
  await order('cancelled', { state: 'cancelled', age: 5 });
  await order('two', { company: 2, state: 'draft', age: 60 });
  await order('twoWay', { company: 2, state: 'sent', due: 1 });
  await order('three', { company: 3, state: 'draft', age: 70 });
});

afterAll(async () => {
  await asMigrator(async (m) => {
    await m`update vendors set is_active = false where id in (${vendor}, ${other}, ${quiet})`;
    await m`update items set archived_at = coalesce(archived_at, now()), is_active = false
             where id = ${plain}`;
  });
  await closeDb();
});

const work = (who: Principal, input: ListPurchaseWorkInput): Promise<PurchaseWorkPageDto> =>
  asPrincipal(who, (ctx) => listPurchaseWork(ctx, { search: f.tag, limit: 100, ...input }, NOW));

/** The page's orders by the names above, in the page's order. */
function names(page: PurchaseWorkPageDto): (string | undefined)[] {
  const byId = new Map(Object.entries(po).map(([name, o]) => [o.id, name]));
  return page.items.map((row) => byId.get(row.id));
}

function run<T>(who: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(who, async (context): Promise<unknown> =>
    runCommand(command, { context, audit, outbox }, await asShownNow(command, input)),
  ) as Promise<T>;
}

const one = (who: Principal, entityIds: number[]): Principal => ({ ...who, entityIds });

/** What a person holds in All companies with these roles, one in each company from 1 on. */
const inEvery = (...roles: StaffRoleKey[]): Principal['permissions'] =>
  intersectGrants(
    roles.map((roleKey, i): EntityGrants => ({
      entityId: i + 1,
      entityName: `Company ${String(i + 1)}`,
      roleKey,
      teamId: null,
      grants: grantsForRole(roleKey),
    })),
  );

describe('Purchase orders: the three views (B1)', () => {
  it('puts what is late first, then the drafts and the orders to send, whoever waits longest first', async () => {
    const page = await work(one(manager, [1]), { view: 'attention' });
    expect(names(page)).toEqual([
      'lateLong',
      'toSendLate',
      'lateShort',
      'approveOld',
      'reorder',
      'noRate',
      'approveNew',
      'toSend',
    ]);
    expect(page.items.map((r) => r.waitsFor)).toEqual([
      'late',
      'send',
      'late',
      'approval',
      'reorder',
      'approval',
      'approval',
      'send',
    ]);
    expect(page.nextCursor).toBeNull();
  });

  it('shows what is due in by its day, the late ones leading and one with no day last', async () => {
    expect(names(await work(one(manager, [1]), { view: 'due' }))).toEqual([
      'lateLong',
      'lateShort',
      'onItsWay',
      'noDay',
    ]);
  });

  it('shows what came in or was closed, the last first, and the cancelled ones only when asked', async () => {
    const who = one(manager, [1]);
    expect(names(await work(who, { view: 'received' }))).toEqual(['closed', 'received']);
    expect(names(await work(who, { view: 'received', only: 'cancelled' }))).toEqual(['cancelled']);
  });

  it('says on each row the vendor, the first item and how many more, the day, the hub and whom to call', async () => {
    const page = await work(one(manager, [1]), { view: 'attention' });
    const row = (name: string) => page.items.find((r) => r.id === po[name]?.id);
    expect(row('approveOld')).toMatchObject({
      poNo: po.approveOld?.poNo,
      entityId: 1,
      vendorId: vendor,
      vendorName: `Alpha ${f.tag}`,
      hubId: f.hub,
      state: 'draft',
      firstItem: expect.stringContaining(f.tag) as string,
      moreItems: 2,
      personName: 'First person',
      expectedAt: null,
      overdue: false,
      daysLate: null,
      lastReceipt: null,
    });
    expect(row('approveNew')).toMatchObject({ hubId: hubTwo, moreItems: 0 });
    expect(row('lateLong')).toMatchObject({
      expectedAt: dayFrom(-19),
      overdue: true,
      daysLate: 19,
    });
    expect(row('lateShort')).toMatchObject({ personName: null, daysLate: 9 });
  });

  it('narrows a view to one kind of row, and refuses a kind the view does not hold', async () => {
    const who = one(manager, [1]);
    const only = async (kind: ListPurchaseWorkInput['only']) =>
      names(await work(who, { view: 'attention', only: kind }));
    expect(await only('approve')).toEqual(['approveOld', 'noRate', 'approveNew']);
    expect(await only('reorder')).toEqual(['reorder']);
    expect(await only('send')).toEqual(['toSendLate', 'toSend']);
    expect(await only('late')).toEqual(['lateLong', 'toSendLate', 'lateShort']);
    await expect(work(who, { view: 'due', only: 'approve' })).rejects.toMatchObject({
      code: 'validation_failed',
    });
    await expect(work(who, { only: 'late' })).rejects.toMatchObject({ code: 'validation_failed' });
  });

  it('gives the addresses other screens link to rows of their own name', async () => {
    const who = one(manager, [1]);
    expect(names(await work(who, PURCHASE_WORK_ADDRESSES.approve))).toEqual([
      'approveOld',
      'noRate',
      'approveNew',
    ]);
    expect(names(await work(who, PURCHASE_WORK_ADDRESSES.late))).toContain('lateLong');
    expect(names(await work(who, PURCHASE_WORK_ADDRESSES.due))).toContain('noDay');
  });

  it('is narrowed by hub and by vendor', async () => {
    const who = one(manager, [1]);
    expect(names(await work(who, { view: 'attention', hubId: hubTwo }))).toEqual(['approveNew']);
    expect(names(await work(who, { view: 'attention', vendorId: other }))).toEqual(['lateShort']);
    expect(names(await work(who, { view: 'received', vendorId: other }))).toEqual([]);
  });

  it('is searched by the vendor, by an item of any line and by any part of the number', async () => {
    const who = one(manager, [1]);
    const search = async (text: string, view: ListPurchaseWorkInput['view'] = 'attention') =>
      names(await work(who, { view, search: text }));
    expect(await search(`beta ${f.tag}`)).toEqual(['lateShort']);
    // On the second line of one and the only line of another, whether it has a rate or not.
    expect(await search(`zeta clamp ${f.tag}`)).toEqual(['approveOld', 'reorder', 'noRate']);
    expect(await search(`bwp-${f.tag}`)).toEqual(['approveOld', 'reorder', 'noRate']);
    expect(await search((po.toSend?.poNo ?? '').toLowerCase())).toEqual(['toSend']);
    expect(await search(`${f.tag}-011`, 'received')).toEqual(['received']);
    // A sign the search language uses is a letter like any other.
    expect(await search(`${f.tag}%`)).toEqual([]);
    expect(await search(`${f.tag}_011`, 'received')).toEqual([]);
  });

  it('opens on the work of the person: what needs somebody for who writes or approves, else what is due in', async () => {
    for (const { key } of ROLE_SEED) {
      const who = principalFor(key, [1]);
      const acts = who.permissions.some(
        (g) => g.key === 'procurement.po.write' || g.key === 'procurement.po.approve',
      );
      expect(purchaseWorkOpensOn(who), key).toBe(acts ? 'attention' : 'due');
    }
    expect((await work(one(manager, [1]), {})).view).toBe('attention');
    expect((await work(one(gm, [1]), {})).view).toBe('due');
    expect((await work(one(accounts, [1]), {})).view).toBe('due');
  });
});

describe('the days and the order of the lists', () => {
  it('calls an order late a week after its day, not the day after', async () => {
    await order('threeDays', { state: 'sent', due: -3 });
    await order('eightDays', { state: 'sent', due: -8 });
    try {
      const who = one(manager, [1]);
      const due = await work(who, { view: 'due' });
      const row = (name: string) => due.items.find((r) => r.id === po[name]?.id);
      expect(row('threeDays')).toMatchObject({ overdue: false, daysLate: null, waitsFor: 'goods' });
      expect(row('eightDays')).toMatchObject({ overdue: true, daysLate: 8, waitsFor: 'late' });
      const late = names(await work(who, { view: 'attention', only: 'late' }));
      expect(late).toContain('eightDays');
      expect(late).not.toContain('threeDays');
      const [counted] = (
        await asPrincipal(who, (ctx) => listVendorWork(ctx, { search: `Alpha ${f.tag}` }, NOW))
      ).items;
      const open = await work(who, { view: 'open', vendorId: vendor });
      expect(counted?.orders?.late).toBe(open.items.filter((r) => r.waitsFor === 'late').length);
    } finally {
      await put('cancelled', po.threeDays?.id, po.eightDays?.id);
    }
  });

  it('puts what came in last first, whichever was ordered first', async () => {
    await order('madeFirst', { state: 'received', age: 200 });
    await order('madeLast', { state: 'received', age: 100 });
    // The older order was finished an hour ago, the newer one three hours ago.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        for (const [name, hours] of [
          ['madeFirst', 1],
          ['madeLast', 3],
        ] as const) {
          await tx`update purchase_orders
                      set state_changed_at = ${new Date(NOW.getTime() - hours * 3600 * 1000)}
                    where id = ${po[name]?.id ?? ''}`;
        }
      }),
    );
    try {
      const page = names(await work(one(manager, [1]), { view: 'received' }));
      expect(page.filter((name) => name?.startsWith('made') === true)).toEqual([
        'madeFirst',
        'madeLast',
      ]);
    } finally {
      await put('cancelled', po.madeFirst?.id, po.madeLast?.id);
    }
  });
});

describe('the pages of a view', () => {
  /** Every page of a view by two rows, with something done to the orders between two pages. */
  async function paged(input: ListPurchaseWorkInput, between?: () => Promise<void>) {
    const seen: (string | undefined)[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 20; page += 1) {
      const answer = await work(one(manager, [1]), {
        ...input,
        limit: 2,
        ...(cursor === undefined ? {} : { cursor }),
      });
      seen.push(...names(answer));
      if (answer.nextCursor === null) return seen;
      cursor = answer.nextCursor;
      if (page === 0) await between?.();
    }
    throw new Error('the pages do not end');
  }

  it.each(['attention', 'due', 'received', 'open'] as const)(
    'hold every row of %s once, in the order of the whole',
    async (view) => {
      expect(await paged({ view })).toEqual(names(await work(one(manager, [1]), { view })));
    },
  );

  it('neither repeat nor lose a row when orders are made or leave the view meanwhile', async () => {
    const before = names(await work(one(manager, [1]), { view: 'attention' }));
    const seen = await paged({ view: 'attention' }, async () => {
      await order('pagedLate', { state: 'sent', due: -20 });
      await order('pagedNew', { state: 'draft', age: 0 });
      // One already shown is gone: what follows it does not move up a place.
      await put('received', po.lateLong?.id);
    });
    await put('sent', po.lateLong?.id);
    await put('cancelled', po.pagedLate?.id, po.pagedNew?.id);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.filter((name) => name !== 'pagedNew')).toEqual(before);
    expect(seen).toContain('pagedNew');
  });

  it('keep the first page’s day, so midnight moves no row across a page', async () => {
    const who = one(manager, [1]);
    const first = await work(who, { view: 'attention', limit: 2 });
    // Read a week later: what became late since would move ahead of the cursor and be lost.
    const later = new Date(NOW.getTime() + 30 * 24 * 3600 * 1000);
    const rest = await asPrincipal(who, (ctx) =>
      listPurchaseWork(
        ctx,
        { view: 'attention', search: f.tag, limit: 100, cursor: first.nextCursor ?? '' },
        later,
      ),
    );
    expect([...names(first), ...names(rest)]).toEqual(
      names(await work(who, { view: 'attention' })),
    );
    expect(rest.items.find((r) => r.id === po.toSend?.id)?.overdue).toBe(false);
  });

  it('refuse a cursor that is not one', async () => {
    await expect(work(manager, { view: 'due', cursor: 'nonsense' })).rejects.toMatchObject({
      code: 'validation_failed',
    });
  });
});

describe('the companies of the lists', () => {
  it('reads the company named, or every company of the request, and never another', async () => {
    const everyone = names(await work(one(manager, [1, 2]), { view: 'attention' }));
    expect(everyone).toContain('two');
    expect(everyone).toContain('approveOld');
    expect(everyone).not.toContain('three');
    expect(names(await work(one(manager, [1, 2]), { view: 'attention', entityId: 2 }))).toEqual([
      'two',
    ]);
    expect(names(await work(one(manager, [2]), { view: 'due' }))).toEqual(['twoWay']);
    await expect(work(one(manager, [1]), { view: 'due', entityId: 2 })).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(
      asPrincipal(one(manager, [1]), (ctx) => readPurchaseTabs(ctx, { entityId: 2 }, NOW)),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('counts each tab over the same companies, up to 100', async () => {
    const tabs = (who: Principal, input = {}) =>
      asPrincipal(who, (ctx) => readPurchaseTabs(ctx, input, NOW));
    const total = async (view: 'attention' | 'due' | 'received', who: Principal) => {
      const [row] = await asMigrator(
        (m) => m<{ n: number }[]>`
          select count(*)::int as n from purchase_orders p
           where p.entity_id = any(${who.entityIds}::int[])
             and case ${view}
                   when 'due' then p.state in ('sent', 'partially_received')
                   when 'received' then p.state in ('received', 'closed')
                   else p.state in ('draft', 'approved')
                        or (p.state in ('sent', 'partially_received')
                            and p.expected_at + ${WORKSHOP_DEFAULTS.procurement.overdueAfterDays}::int < ${dayFrom(0)}::date) end`,
      );
      return Math.min(row?.n ?? 0, 100);
    };
    for (const who of [one(manager, [1]), one(manager, [1, 2])]) {
      expect(await tabs(who)).toEqual({
        attention: await total('attention', who),
        due: await total('due', who),
        received: await total('received', who),
      });
    }
    expect(await tabs(one(manager, [1, 2]), { entityId: 2 })).toEqual(
      await tabs(one(manager, [2])),
    );
  });

  it('refuses every role that reads no order, and answers nobody without a context', async () => {
    for (const { key } of ROLE_SEED) {
      const grants = grantsForRole(key);
      const reads = grants.some(
        (g) => g.key === 'inventory.stock.read' && (g.scope === 'entity' || g.scope === 'all'),
      );
      const who = principalFor(key, [1]);
      const queries: Record<string, (ctx: RequestContext) => Promise<unknown>> = {
        listPurchaseWork: (ctx) => listPurchaseWork(ctx, { view: 'due' }, NOW),
        readPurchaseTabs: (ctx) => readPurchaseTabs(ctx, {}, NOW),
        readPurchaseArrivals: (ctx) =>
          readPurchaseArrivals(ctx, { purchaseOrderId: po.lateLong?.id ?? '' }),
      };
      for (const [name, query] of Object.entries(queries)) {
        const outcome = await asPrincipal(who, query).then(
          () => 'answered',
          (e: unknown) => (e as { code?: string }).code,
        );
        expect(outcome, `${key} ${name}`).toBe(reads ? 'answered' : 'forbidden');
      }
    }
    expect(await withoutContext(sql`select id from purchase_orders limit 1`)).toEqual([]);
  });

  it('answers a made-up role that writes orders and reads no stock the same everywhere: nothing', async () => {
    // The hub of an order is a stock reader's to see, so a number beside a tab would stand over an
    // empty list.
    const writer = principalFor('inventory_manager', [1], {
      permissions: [
        { key: 'procurement.po.write', scope: 'entity' },
        { key: 'procurement.rate.read', scope: 'entity' },
      ],
    });
    const id = po.approveOld?.id ?? '';
    const reads: ((ctx: RequestContext) => Promise<unknown>)[] = [
      (ctx) => listPurchaseWork(ctx, { view: 'open' }, NOW),
      (ctx) => readPurchaseTabs(ctx, {}, NOW),
      (ctx) => readPurchaseOrderWorth(ctx, { purchaseOrderIds: [id] }, NOW),
      (ctx) => readPurchaseArrivals(ctx, { purchaseOrderId: id }),
      (ctx) => getPurchaseOrder(ctx, { purchaseOrderId: id }, NOW),
    ];
    for (const read of reads) {
      await expect(asPrincipal(writer, read)).rejects.toMatchObject({ code: 'forbidden' });
    }
    const page = await asPrincipal(writer, (ctx) => listVendorWork(ctx, { search: f.tag }, NOW));
    expect(page.items.map((v) => v.orders)).toEqual([null, null]);
    // Every role that writes orders reads the stock, so nobody loses a page by it.
    for (const { key } of ROLE_SEED) {
      const keys = grantsForRole(key).map((g) => g.key);
      if (keys.includes('procurement.po.write')) {
        expect(keys, key).toContain('inventory.stock.read');
      }
    }
  });

  it('in All companies, asks the right in every one of them', async () => {
    // An Inventory Manager of company 1 who is a tele-caller in company 2.
    const mixed = principalFor('inventory_manager', [1, 2], {
      permissions: inEvery('inventory_manager', 'tele_caller_lc'),
    });
    await expect(work(mixed, { view: 'attention' })).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      asPrincipal(mixed, (ctx) =>
        readPurchaseOrderWorth(ctx, { purchaseOrderIds: [po.approveOld?.id ?? ''] }),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
    // The same person with company 1 alone has the rights of company 1.
    expect(names(await work(principalFor('inventory_manager', [1]), { view: 'due' }))).toContain(
      'onItsWay',
    );
    // A General Manager of company 2 loses the rates of company 1 with both open.
    const narrower = principalFor('inventory_manager', [1, 2], {
      permissions: inEvery('inventory_manager', 'general_manager'),
    });
    expect(names(await work(narrower, { view: 'attention' }))).toContain('two');
    expect((await work(narrower, {})).view).toBe('due');
    await expect(
      asPrincipal(narrower, (ctx) =>
        readPurchaseOrderWorth(ctx, { purchaseOrderIds: [po.approveOld?.id ?? ''] }),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('answers the reader pool as it answers app_user', async () => {
    const reads: Record<string, (ctx: RequestContext) => Promise<unknown>> = {
      attention: (ctx) =>
        listPurchaseWork(ctx, { view: 'attention', search: `alpha ${f.tag}` }, NOW),
      received: (ctx) => listPurchaseWork(ctx, { view: 'received', search: f.tag }, NOW),
      open: (ctx) => listPurchaseWork(ctx, { view: 'open', vendorId: vendor }, NOW),
      tabs: (ctx) => readPurchaseTabs(ctx, {}, NOW),
      worth: (ctx) =>
        readPurchaseOrderWorth(ctx, { purchaseOrderIds: [po.approveOld?.id ?? ''] }, NOW),
      arrivals: (ctx) => readPurchaseArrivals(ctx, { purchaseOrderId: po.lateLong?.id ?? '' }),
      vendors: (ctx) => listVendorWork(ctx, { search: f.tag }, NOW),
      vendorTabs: (ctx) => readVendorTabs(ctx),
    };
    const who = one(manager, [1, 2]);
    for (const [name, query] of Object.entries(reads)) {
      const primary = await executeQuery(who, {}, query, { name, pool: 'app_user' });
      const replica = await executeQuery(who, {}, query, { name });
      expect(replica, name).toEqual(primary);
    }
  });
});

describe('no rate, and nothing that tells of one', () => {
  it('answers a reader without the right exactly as one with it, a missing rate included', async () => {
    const holder = one(manager, [1]);
    const plainReader = one(gm, [1]);
    expect(plainReader.permissions.some((g) => g.key === 'procurement.rate.read')).toBe(false);
    for (const input of [
      { view: 'attention' },
      { view: 'attention', only: 'approve' },
      { view: 'attention', search: `zeta clamp ${f.tag}` },
      { view: 'due' },
      { view: 'received' },
      { view: 'open', vendorId: vendor },
    ] satisfies ListPurchaseWorkInput[]) {
      expect(await work(plainReader, input), JSON.stringify(input)).toEqual(
        await work(holder, input),
      );
    }
    // The draft whose second line has no rate looks as the one that has them all.
    const page = await work(plainReader, { view: 'attention' });
    const [whole, lacking] = ['approveNew', 'noRate'].map((name) =>
      page.items.find((r) => r.id === po[name]?.id),
    );
    expect(lacking?.waitsFor).toBe(whole?.waitsFor);
    expect(JSON.stringify(page)).not.toMatch(/rate|amount|total|1180|worth/i);
  });

  it('does not move when a rate is added, changed or taken away', async () => {
    const who = one(gm, [1]);
    const before = await work(who, { view: 'attention' });
    const tabs = await asPrincipal(who, (ctx) => readPurchaseTabs(ctx, {}, NOW));
    await asMigrator(
      (m) => m`
        with gone as (delete from po_line_rates r using po_lines l
                       where l.id = r.po_line_id and l.po_id = ${po.approveNew?.id ?? ''} returning 1)
        update po_line_rates r set unit_rate = 999999, amount = 9999990 from po_lines l
         where l.id = r.po_line_id and l.po_id = ${po.approveOld?.id ?? ''} and l.line_no = 1`,
    );
    try {
      expect(await work(who, { view: 'attention' })).toEqual(before);
      expect(await asPrincipal(who, (ctx) => readPurchaseTabs(ctx, {}, NOW))).toEqual(tabs);
      expect(names(await work(who, { view: 'attention', search: '999999' }))).toEqual([]);
    } finally {
      await asMigrator(async (m) => {
        await m`update po_line_rates r set unit_rate = 100, amount = 1000 from po_lines l
                 where l.id = r.po_line_id and l.po_id = ${po.approveOld?.id ?? ''} and l.line_no = 1`;
        await m`insert into po_line_rates (po_line_id, entity_id, unit_rate, amount, created_by)
                select l.id, l.entity_id, 100, 1000, ${manager.id} from po_lines l
                 where l.po_id = ${po.approveNew?.id ?? ''}`;
      });
    }
  });
});

describe('what a page of orders comes to (B2)', () => {
  const worth = (who: Principal, ids: string[]) =>
    asPrincipal(who, (ctx) => readPurchaseOrderWorth(ctx, { purchaseOrderIds: ids }, NOW));

  it('is refused to every role without procurement.rate.read, agents included', async () => {
    for (const { key } of ROLE_SEED) {
      const who = principalFor(key, [1]);
      const may =
        who.permissions.some(
          (g) => g.key === 'procurement.rate.read' && (g.scope === 'entity' || g.scope === 'all'),
        ) &&
        who.permissions.some(
          (g) => g.key === 'inventory.stock.read' && (g.scope === 'entity' || g.scope === 'all'),
        );
      const outcome = await worth(who, [po.approveOld?.id ?? '']).then(
        () => 'answered',
        (e: unknown) => (e as { code?: string }).code,
      );
      expect(outcome, key).toBe(may ? 'answered' : 'forbidden');
      if (key.startsWith('agent:')) expect(may, key).toBe(false);
    }
  });

  it('is the total of the order’s own page, for every order of a page in one read', async () => {
    const who = one(manager, [1]);
    const ids = (await work(who, { view: 'attention' })).items.map((r) => r.id);
    let statements = 0;
    const { items } = await asPrincipal(who, (ctx) => {
      const tx = new Proxy(ctx.tx, {
        get(target, key, receiver) {
          if (key === 'execute') statements += 1;
          return Reflect.get(target, key, receiver) as unknown;
        },
      });
      return readPurchaseOrderWorth({ ...ctx, tx }, { purchaseOrderIds: ids }, NOW);
    });
    expect(statements).toBe(1);
    expect(items.map((o) => o.id)).toEqual(ids);
    for (const item of items) {
      const sheet = await asPrincipal(who, (ctx) =>
        getPurchaseOrder(ctx, { purchaseOrderId: item.id }, NOW),
      );
      expect('totals' in sheet).toBe(true);
      if (!('totals' in sheet)) continue;
      expect(item.totals).toEqual(sheet.totals);
      expect(item.approvalHolds).toEqual(sheet.approvalHolds);
      expect(item.updatedAt).toBe(sheet.updatedAt);
    }
    // 10 at 100 with 18 % GST.
    expect(items.find((o) => o.id === po.approveNew?.id)?.totals?.grandTotal).toBe('1180.00');
    expect(items.find((o) => o.id === po.noRate?.id)).toMatchObject({
      totals: null,
      approvalHolds: expect.arrayContaining(['po_lines_incomplete']) as string[],
    });
  });

  it('leaves out an order of another company and one that is not there', async () => {
    const ids = [po.two?.id ?? '', newId(), po.toSend?.id ?? ''];
    expect((await worth(one(manager, [1]), ids)).items.map((o) => o.id)).toEqual([po.toSend?.id]);
    expect((await worth(one(manager, [1, 2]), ids)).items).toHaveLength(2);
  });

  it('gives an approver what the approval asks for, and an order changed since is not approved', async () => {
    const drafted = await run<Seeded>(manager, createPurchaseOrder, {
      entityId: 1,
      vendorId: vendor,
      deliverToWarehouseId: f.hub,
      lines: [{ itemId: f.cable, qty: '10', rate: '100' }],
    });
    const who = one(checker, [1]);
    const seen = async () => {
      const [item] = (await worth(who, [drafted.id])).items;
      if (item === undefined) throw new Error('the approver reads the order');
      expect(item.approvalHolds).toEqual([]);
      return {
        purchaseOrderId: drafted.id,
        seenTotal: item.totals?.grandTotal ?? null,
        seenUpdatedAt: item.updatedAt,
      };
    };
    const first = await seen();
    expect(first.seenTotal).toBe('1180.00');
    await run(manager, updatePurchaseOrder, {
      purchaseOrderId: drafted.id,
      lines: [{ itemId: f.cable, qty: '20', rate: '100' }],
    });
    // As the approver saw it: refused, by the total and by the time each on its own.
    const changed = { code: 'conflict', details: { reason: 'concurrent_change' } };
    await expect(run(who, approvePurchaseOrder, first)).rejects.toMatchObject(changed);
    const second = await seen();
    expect(second.seenTotal).toBe('2360.00');
    await expect(
      run(who, approvePurchaseOrder, { ...second, seenTotal: first.seenTotal }),
    ).rejects.toMatchObject(changed);
    await expect(
      run(who, approvePurchaseOrder, { ...second, seenUpdatedAt: first.seenUpdatedAt }),
    ).rejects.toMatchObject(changed);
    expect(await run<{ state: string }>(who, approvePurchaseOrder, second)).toMatchObject({
      state: 'approved',
    });
  });
});

describe('what came in on an order (B3) and a vendor’s open orders (B5)', () => {
  it('shows each receipt with its bin and serial numbers, a reversed one too, and whom to call', async () => {
    const drafted = await run<Seeded>(manager, createPurchaseOrder, {
      entityId: 1,
      vendorId: vendor,
      deliverToWarehouseId: f.hub,
      lines: [
        { itemId: f.cable, qty: '10', rate: '4817.29' },
        { itemId: f.pump, qty: '2', rate: '4817.29' },
      ],
    });
    await run(checker, approvePurchaseOrder, await orderSeen(checker, drafted.id));
    await run(manager, sendPurchaseOrder, { purchaseOrderId: drafted.id, via: 'by_hand' });
    const lines = await asMigrator(
      (m) =>
        m<{ id: string }[]>`select id from po_lines where po_id = ${drafted.id} order by line_no`,
    );
    const [cable, pump] = lines.map((l) => l.id);
    const wrong = await run<{ id: string }>(manager, postGoodsReceipt, {
      purchaseOrderId: drafted.id,
      seen: await receivedSeen(drafted.id),
      lines: [{ poLineId: cable, qty: '1' }],
    });
    await run(manager, reverseGoodsReceipt, { receiptId: wrong.id, reason: 'Wrong order' });
    const right = await run<{ id: string; grnNo: string }>(manager, postGoodsReceipt, {
      purchaseOrderId: drafted.id,
      seen: await receivedSeen(drafted.id),
      vendorInvoiceNo: 'INV/77',
      vendorInvoiceDate: dayFrom(-1),
      lines: [
        { poLineId: cable, qty: '4', binId: f.binA },
        { poLineId: pump, qty: '2', serialNos: [`BW-${f.tag}-2`, `BW-${f.tag}-1`] },
      ],
    });
    const read = (who: Principal) =>
      asPrincipal(who, (ctx) => readPurchaseArrivals(ctx, { purchaseOrderId: drafted.id }));
    const answer = await read(one(gm, [1]));
    expect(answer.person).toEqual({
      name: 'First person',
      role: 'Dispatch',
      phone: '+919800000001',
    });
    expect(answer.receipts.map((r) => [r.id, r.state])).toEqual([
      [right.id, 'posted'],
      [wrong.id, 'reversed'],
    ]);
    expect(answer.receipts[0]).toMatchObject({
      grnNo: right.grnNo,
      vendorInvoiceNo: 'INV/77',
      vendorInvoiceDate: dayFrom(-1),
      lines: [
        { itemId: f.cable, qty: '4.000', binCode: 'A1', serials: [] },
        {
          itemId: f.pump,
          qty: '2.000',
          serials: [{ serialNo: `BW-${f.tag}-1` }, { serialNo: `BW-${f.tag}-2` }],
        },
      ],
    });
    // Who took the wrong one back, when and why; the one that stands says nothing of it.
    expect(answer.receipts[0]?.reversal).toBeNull();
    expect(answer.receipts[1]?.reversal).toEqual({
      at: expect.any(String) as string,
      byName: 'test inventory_manager',
      reason: 'Wrong order',
    });
    expect(JSON.stringify(answer)).not.toMatch(/4817|rate|amount|cost/i);
    expect(await read(one(manager, [1]))).toEqual(answer);
    // The list says the last receipt that stands, not the reversed one.
    const page = await work(one(manager, [1]), { view: 'due', search: drafted.poNo });
    expect(page.items[0]?.lastReceipt).toMatchObject({
      grnNo: right.grnNo,
      vendorInvoiceNo: 'INV/77',
    });
    // Another company's reader is told the order is not there.
    await expect(read(one(manager, [2]))).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'purchase_order_missing' },
    });
    // A later one that is taken back leaves the list naming the one that stands.
    const later = await run<{ id: string }>(manager, postGoodsReceipt, {
      purchaseOrderId: drafted.id,
      seen: await receivedSeen(drafted.id),
      lines: [{ poLineId: cable, qty: '1' }],
    });
    await run(manager, reverseGoodsReceipt, { receiptId: later.id, reason: 'Counted twice' });
    const after = await work(one(manager, [1]), { view: 'due', search: drafted.poNo });
    expect(after.items[0]?.lastReceipt?.grnNo).toBe(right.grnNo);
    await put('closed', drafted.id);
  });

  it('says of goods in a bin for damaged goods that they are held', async () => {
    const drafted = await run<Seeded>(manager, createPurchaseOrder, {
      entityId: 1,
      vendorId: vendor,
      deliverToWarehouseId: f.hub,
      lines: [{ itemId: f.cable, qty: '10', rate: '12' }],
    });
    await run(checker, approvePurchaseOrder, await orderSeen(checker, drafted.id));
    await run(manager, sendPurchaseOrder, { purchaseOrderId: drafted.id, via: 'by_hand' });
    const [line] = await asMigrator(
      (m) => m<{ id: string }[]>`select id from po_lines where po_id = ${drafted.id}`,
    );
    const bin = newId();
    await asMigrator(
      (m) => m`insert into bins (id, warehouse_id, code, kind, created_by)
               values (${bin}, ${f.hub}, ${`Q-${f.tag}`}, 'quarantine', ${manager.id})`,
    );
    for (const [qty, binId] of [
      ['8', f.binA],
      ['2', bin],
    ]) {
      await run(manager, postGoodsReceipt, {
        purchaseOrderId: drafted.id,
        seen: await receivedSeen(drafted.id),
        lines: [{ poLineId: line?.id, qty, binId }],
      });
    }
    const { receipts } = await asPrincipal(one(gm, [1]), (ctx) =>
      readPurchaseArrivals(ctx, { purchaseOrderId: drafted.id }),
    );
    expect(receipts.map((r) => r.lines.map((l) => [l.qty, l.held]))).toEqual([
      [['2.000', true]],
      [['8.000', false]],
    ]);
    await put('closed', drafted.id);
  });

  it('lists a vendor’s open orders of the companies of the request, by their day', async () => {
    const open = (who: Principal) => work(who, { view: 'open', vendorId: vendor });
    expect(names(await open(one(manager, [1]))).slice(0, 4)).toEqual([
      'lateLong',
      'toSendLate',
      'onItsWay',
      'toSend',
    ]);
    expect(names(await open(one(manager, [1])))).toContain('noDay');
    expect(names(await open(one(manager, [2])))).toEqual(['twoWay', 'two']);
  });

  it('says of a draft that its vendor is archived', async () => {
    const who = one(manager, [1]);
    const read = async () =>
      (await work(who, { view: 'attention' })).items.find((r) => r.id === po.approveOld?.id);
    expect(await read()).toMatchObject({ vendorArchived: false });
    const archived = (yes: boolean) =>
      asMigrator((m) => m`update vendors set is_active = ${!yes} where id = ${vendor}`);
    await archived(true);
    try {
      expect(await read()).toMatchObject({ vendorArchived: true, waitsFor: 'approval' });
    } finally {
      await archived(false);
    }
  });

  it('holds every order of a vendor that has not ended at one address, its drafts too', async () => {
    const who = one(manager, [1]);
    const all = await work(who, { ...PURCHASE_WORK_ADDRESSES.open, vendorId: vendor });
    const expected = await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from purchase_orders
         where vendor_id = ${vendor} and entity_id = 1
           and state not in ('received', 'closed', 'cancelled')`,
    );
    expect(new Set(all.items.map((r) => r.id))).toEqual(new Set(expected.map((o) => o.id)));
    for (const name of ['approveOld', 'approveNew', 'noRate', 'reorder', 'toSend', 'onItsWay']) {
      expect(names(all)).toContain(name);
    }
  });
});

describe('the vendors with what is open (B4)', () => {
  const vendors = (who: Principal, input = {}) =>
    asPrincipal(who, (ctx) => listVendorWork(ctx, { search: f.tag, ...input }, NOW));

  it('says whom to call, the kinds of goods, the days and the orders open and late', async () => {
    const page = await vendors(one(manager, [1]));
    expect(page.items.map((v) => v.id)).toEqual([vendor, other]);
    const categories = await asMigrator(
      (m) => m<{ category: string }[]>`
        select category from items where id in (${f.cable}, ${plain}) order by category`,
    );
    expect(page.items[0]).toMatchObject({
      name: `Alpha ${f.tag}`,
      city: `Jodhpur ${f.tag}`,
      kind: 'supplier',
      isActive: true,
      person: { name: 'First person', role: 'Dispatch', phone: '+919800000001' },
      goods: categories.map((c) => c.category),
      leadTimeDays: 3,
    });
    expect(page.items[1]).toMatchObject({ person: null, city: null, orders: { open: 1, late: 1 } });
    expect(JSON.stringify(page)).not.toMatch(/rate|amount|quote/i);
  });

  it('counts for a vendor the orders its own list shows, in the companies of the request alone', async () => {
    for (const companies of [[1], [2], [1, 2], [1, 2, 3]]) {
      const who = one(manager, companies);
      const listed = await work(who, { view: 'open', vendorId: vendor });
      const [row] = (await vendors(who)).items;
      expect(row?.orders, companies.join()).toEqual({
        open: listed.items.length,
        late: listed.items.filter((r) => r.waitsFor === 'late').length,
      });
    }
  });

  it('counts as late only what the vendor was sent, never an approved order past its day', async () => {
    const who = one(manager, [1]);
    const orders = async () => (await vendors(who)).items.find((v) => v.id === vendor)?.orders;
    const before = await orders();
    // `toSendLate` is approved, its day long past, and nobody has sent it: without it no less is late.
    await put('cancelled', po.toSendLate?.id);
    try {
      expect(await orders()).toEqual({ open: (before?.open ?? 0) - 1, late: before?.late });
    } finally {
      await put('approved', po.toSendLate?.id);
    }
  });

  it('has a tab for suppliers, contractors and the archived ones, counted to 100', async () => {
    const who = one(manager, [1]);
    expect((await vendors(who, { view: 'contractors' })).items.map((v) => v.id)).toEqual([quiet]);
    expect((await vendors(who, { view: 'contractors' })).items[0]).toMatchObject({
      goods: [],
      orders: { open: 0, late: 0 },
    });
    await asMigrator((m) => m`update vendors set is_active = false where id = ${other}`);
    try {
      expect((await vendors(who)).items.map((v) => v.id)).toEqual([vendor]);
      expect((await vendors(who, { view: 'archived' })).items.map((v) => v.id)).toEqual([other]);
      const [all] = await asMigrator(
        (m) => m<{ suppliers: number; contractors: number; archived: number }[]>`
          select least(100, count(*) filter (where is_active and kind = 'supplier'))::int as suppliers,
                 least(100, count(*) filter (where is_active and kind = 'contractor'))::int as contractors,
                 least(100, count(*) filter (where not is_active))::int as archived from vendors`,
      );
      expect(await asPrincipal(who, (ctx) => readVendorTabs(ctx))).toEqual(all);
    } finally {
      await asMigrator((m) => m`update vendors set is_active = true where id = ${other}`);
    }
  });

  it('is found by the name, the town or an item, and narrowed to a kind of goods', async () => {
    const who = one(manager, [1]);
    const ids = async (input: object) => (await vendors(who, input)).items.map((v) => v.id);
    expect(await ids({ search: `beta ${f.tag}` })).toEqual([other]);
    expect(await ids({ search: `jodhpur ${f.tag}` })).toEqual([vendor]);
    expect(await ids({ search: `zeta clamp ${f.tag}` })).toEqual([vendor]);
    const [pump] = await asMigrator(
      (m) => m<{ category: string }[]>`select category from items where id = ${f.pump}`,
    );
    expect(await ids({ category: pump?.category })).toEqual([other]);
  });

  it('pages by name with no vendor twice or lost', async () => {
    const who = one(manager, [1]);
    const first = await vendors(who, { limit: 1 });
    expect(first.items.map((v) => v.id)).toEqual([vendor]);
    const second = await vendors(who, { limit: 1, cursor: first.nextCursor });
    expect(second.items.map((v) => v.id)).toEqual([other]);
    expect(second.nextCursor).toBeNull();
  });

  it('is refused to a role that reads no vendor; one that reads no order is told of none', async () => {
    let without = 0;
    for (const { key } of ROLE_SEED) {
      const who = principalFor(key, [1]);
      const grant = who.permissions.find((g) => g.key === 'inventory.stock.read');
      const writes = who.permissions.some((g) => g.key === 'procurement.po.write');
      if (grant === undefined && !writes) {
        await expect(vendors(who), key).rejects.toMatchObject({ code: 'forbidden' });
        await expect(
          asPrincipal(who, (ctx) => readVendorTabs(ctx)),
          key,
        ).rejects.toMatchObject({ code: 'forbidden' });
        continue;
      }
      const page = await vendors(who);
      expect(page.items.length, key).toBe(2);
      const reads = grant?.scope === 'entity' || grant?.scope === 'all';
      if (!reads) without += 1;
      expect(
        page.items.every((v) => (v.orders === null) === !reads),
        key,
      ).toBe(true);
    }
    // A reader of stock within their own work alone, whether or not a role is so today.
    const own = principalFor('general_manager', [1], {
      permissions: [{ key: 'inventory.stock.read', scope: 'own' }],
    });
    expect((await vendors(own)).items.map((v) => v.orders)).toEqual([null, null]);
    expect(without).toBeGreaterThanOrEqual(0);
  });
});
