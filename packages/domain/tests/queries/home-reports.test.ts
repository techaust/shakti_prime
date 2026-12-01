import { newId, type Principal } from '@shakti/contracts';
import { asMigrator, asPrincipal, closeDb, principalFor } from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readAgentSpend } from '../../src/queries/agents/spend';
import { readAgeing } from '../../src/queries/finance/ageing';
import { purchaseOrderOverdue } from '../../src/queries/procurement/order-queries';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { remindBefore } from '../../src/stock/reserve';
import { WORKSHOP_DEFAULTS } from '../../src/workshop-defaults';
import {
  agentsOverview,
  cashGroupTotal,
  homeAgents,
  homeCash,
  homeSales,
  homeSalesBySegment,
  homeSlas,
  salesBySegmentGroupTotal,
} from '../../src/queries/home/home';
import { removeReportData, seedReportData, type ReportData } from '../fixtures/report-data';

// RP1a's home figures (docs/03-roadmap-appendix/phase6.md §5, docs/runs/phase6/rp1a-reports.md
// points 6 to 8): the Executive's sales by segment, cash and collections and agents, and the
// General Manager's service figures, each equal to the list or view it summarises for the same
// viewer, and shown only where the viewer's grants read it. Company 4, where other suites leave
// rows, so each assertion is the difference this file makes or a comparison read in one go.

const E = 4;
const NOW = new Date();
let data: ReportData;
/** The ready dispatches the e-way bill figure's test makes, taken away after the file. */
const ewayDispatches: string[] = [];

type Ctx = Parameters<typeof homeSlas>[0];
const as = <T>(who: Principal, read: (ctx: Ctx) => Promise<T>) =>
  asPrincipal(who, (context) => read(context));

beforeAll(async () => {
  data = await seedReportData(E);
});

afterAll(async () => {
  // The holds and purchase orders this file made name no real stock or vendor: take them away.
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from reservations where created_by = ${data.people.executive.id}`;
      await tx`delete from purchase_orders where drafted_by = ${data.people.executive.id}`;
      await tx`delete from eway_bills where dispatch_id = any(${ewayDispatches}::uuid[])`;
      await tx`delete from dispatches where id = any(${ewayDispatches}::uuid[])`;
    }),
  );
  await removeReportData(data);
  await closeDb();
});

describe('homeSalesBySegment', () => {
  it('adds up to the orders confirmed this month, with a dealer’s order as dealer wholesale', async () => {
    const exec = data.people.executive;
    const [before] = await as(exec, (c) => homeSalesBySegment(c, NOW));
    const [first] = data.leads;
    if (first === undefined) throw new Error('no lead');
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        const order = (leadId: string | null, total: string) => tx`
          insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, account_type,
                                    tier_id, place_of_supply_state, supply_kind, state, confirmed_at, confirmed_by,
                                    subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
          values (${newId()}, ${E}, ${`RPTH/${newId()}`}, ${data.fy}, ${leadId === null ? null : newId()}, ${leadId},
                  ${first.accountId}, ${leadId === null ? 'dealer' : 'farm'}, ${newId()}, '08', 'intra',
                  'confirmed', ${NOW}, ${data.people.executive.id}, ${total}, 0, 0, 0, 0, 0, ${total},
                  ${data.people.executive.id})`;
        await order(first.id, '1200.40');
        await order(null, '800.10');
      }),
    );
    const [after] = await as(exec, (c) => homeSalesBySegment(c, NOW));
    const of = (row: typeof after, segment: string) =>
      row?.segments.find((s) => s.segment === segment) ?? { orders: 0, ordersValue: '0.00' };
    const cents = (s: string) => Math.round(Number(s) * 100);
    expect(of(after, 'farmer_pumps').orders - of(before, 'farmer_pumps').orders).toBe(1);
    expect(
      cents(of(after, 'farmer_pumps').ordersValue) - cents(of(before, 'farmer_pumps').ordersValue),
    ).toBe(120040);
    expect(of(after, 'dealer_wholesale').orders - of(before, 'dealer_wholesale').orders).toBe(1);

    // Every figure equals its list: the segments add up to the orders confirmed this month.
    const [sales] = await as(exec, (c) => homeSales(c, NOW));
    const segments = after?.segments ?? [];
    expect(segments.reduce((n, s) => n + s.orders, 0)).toBe(sales?.ordersConfirmed);
    expect(segments.reduce((n, s) => n + cents(s.ordersValue), 0)).toBe(
      cents(sales?.ordersValue ?? '0'),
    );
    const total = salesBySegmentGroupTotal(after === undefined ? [] : [after, after]);
    expect(total.find((s) => s.segment === 'farmer_pumps')?.orders).toBe(
      2 * of(after, 'farmer_pumps').orders,
    );
  });

  it('is refused to a role that reads no company’s leads, and to an agent', async () => {
    await expect(
      as(data.people.inventory_manager, (c) => homeSalesBySegment(c)),
    ).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(
      as(principalFor('agent:chief', [E]), (c) => homeSalesBySegment(c)),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('homeCash', () => {
  it('is the ageing view’s totals for the same viewer', async () => {
    for (const who of [data.people.executive, data.people.accounts, data.people.sales_team_lead]) {
      const [cash] = await as(who, (c) => homeCash(c, NOW));
      const ageing = await as(who, (c) => readAgeing(c, { entityId: E }, NOW));
      expect(cash).toEqual({
        entityId: E,
        outstanding: ageing.totals.total,
        beyond: ageing.totals.beyond,
        beyondDays: ageing.bucketDays[2],
      });
    }
    const total = cashGroupTotal([
      { entityId: 1, outstanding: '10.05', beyond: '1.00', beyondDays: 90 },
      { entityId: 2, outstanding: '0.10', beyond: '0.20', beyondDays: 90 },
    ]);
    expect(total).toEqual({ outstanding: '10.15', beyond: '1.20', beyondDays: 90 });
  });

  it('is refused without finance.read', async () => {
    await expect(as(data.people.project_manager, (c) => homeCash(c, NOW))).rejects.toMatchObject({
      code: 'forbidden',
    });
  });
});

describe('homeAgents', () => {
  it('is Integration health’s spend for the same viewer, with the group’s totals', async () => {
    const exec = data.people.executive;
    const agents = await as(exec, (c) => homeAgents(c, NOW));
    const spend = await as(exec, (c) => readAgentSpend(c, NOW));
    expect(agents).toEqual(
      spend.byAgent.map((a) => ({
        entityId: a.entityId,
        agent: a.agent,
        runsMonthToDate: a.runsMonthToDate,
        spendToday: a.today,
        spendMonthToDate: a.monthToDate,
      })),
    );
    const overview = agentsOverview(agents);
    expect(overview.spendToday).toBe(spend.today);
    expect(overview.spendMonthToDate).toBe(spend.monthToDate);
  });

  it('is refused without the agent controls', async () => {
    await expect(as(data.people.accounts, (c) => homeAgents(c, NOW))).rejects.toMatchObject({
      code: 'forbidden',
    });
  });
});

describe('homeSlas', () => {
  it('counts callbacks due, held orders and quotes about to lapse, with the oldest', async () => {
    const gm = data.people.general_manager;
    const [before] = await as(gm, (c) => homeSlas(c, NOW));
    const [first] = data.leads;
    if (first === undefined) throw new Error('no lead');
    const due = new Date(NOW.getTime() - 3 * 3_600_000);
    const lapses = new Date(NOW.getTime() + 2 * 3_600_000);
    const held = new Date(NOW.getTime() - 5 * 86_400_000);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, kind, due_at, created_by, updated_by)
          values (${newId()}, ${E}, ${first.id}, ${first.accountId}, ${data.people.tele_caller_cc.id}, 'callback',
                  ${due}, ${data.people.tele_caller_cc.id}, ${data.people.tele_caller_cc.id})`;
        await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id, price_list_id,
                            scheme, place_of_supply_state, supply_kind, valid_until, state,
                            subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by, updated_by)
          values (${newId()}, ${E}, ${`RPTH/${newId()}`}, ${data.fy}, ${first.id}, ${first.accountId}, ${newId()},
                  ${newId()}, 'none', '08', 'intra', ${lapses}, 'sent', 0, 0, 0, 0, 0, 0, 0,
                  ${data.people.executive.id}, ${data.people.executive.id})`;
        await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, account_type,
                    tier_id, place_of_supply_state, supply_kind, state, credit_held_at, credit_hold_reason,
                    credit_hold_json, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
          values (${newId()}, ${E}, ${`RPTH/${newId()}`}, ${data.fy}, ${newId()}, ${first.id}, ${first.accountId}, 'farm',
                  ${newId()}, '08', 'intra', 'draft', ${held}, 'credit_limit_exceeded', '{}'::jsonb,
                  0, 0, 0, 0, 0, 0, 0, ${data.people.executive.id})`;
      }),
    );
    const [after] = await as(gm, (c) => homeSlas(c, NOW));
    const n = (f: { count: number } | null | undefined) => f?.count ?? 0;
    expect(n(after?.callbacksDue) - n(before?.callbacksDue)).toBe(1);
    expect(n(after?.quotesLapsing) - n(before?.quotesLapsing)).toBe(1);
    expect(n(after?.ordersHeld) - n(before?.ordersHeld)).toBe(1);
    // The oldest callback is at least as old as this one; the first quote to lapse no later.
    expect(Date.parse(after?.callbacksDue?.at ?? '')).toBeLessThanOrEqual(due.getTime());
    expect(Date.parse(after?.quotesLapsing?.at ?? '')).toBeLessThanOrEqual(lapses.getTime());
    expect(Date.parse(after?.ordersHeld?.at ?? '')).toBeLessThanOrEqual(held.getTime());
    expect(after?.reservationsLapsing).not.toBeNull();
    expect(after?.purchaseOrdersOverdue).not.toBeNull();
  });

  it('counts stock holds ending within the reminder’s days and purchase orders past their limit', async () => {
    const gm = data.people.general_manager;
    const [before] = await as(gm, (c) => homeSlas(c, NOW));
    const by = data.people.executive.id;
    const hour = 3_600_000;
    const day = 86_400_000;
    // Inside the window (in a day), outside it (a day past it), already lapsed, and released.
    const inside = new Date(NOW.getTime() + day);
    const holds: [string, Date][] = [
      ['active', inside],
      ['active', new Date(remindBefore(NOW).getTime() + day)],
      ['active', new Date(NOW.getTime() - hour)],
      ['released', inside],
    ];
    const days = WORKSHOP_DEFAULTS.procurement.overdueAfterDays;
    const today = istCalendarDate(NOW);
    const minus = (n: number) =>
      new Date(Date.parse(`${today}T00:00:00Z`) - n * day).toISOString().slice(0, 10);
    // A day past the limit, well past it while partly received, on the limit's last day, a draft
    // long past, and an order received in full.
    const orders: [string, string][] = [
      ['approved', minus(days + 1)],
      ['partially_received', minus(days + 5)],
      ['sent', minus(days)],
      ['draft', minus(days + 30)],
      ['received', minus(days + 30)],
    ];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        for (const [state, expiresAt] of holds) {
          await tx`insert into reservations (id, entity_id, sales_order_id, sales_order_line_id, item_id, warehouse_id,
                                             bin_id, qty, state, expires_at, release_kind, created_by)
            values (${newId()}, ${E}, ${newId()}, ${newId()}, ${newId()}, ${newId()}, ${newId()}, 1, ${state},
                    ${expiresAt}, ${state === 'released' ? 'moved' : null}, ${by})`;
        }
        for (const [state, expectedAt] of orders) {
          const approved = state !== 'draft';
          const sent = ['sent', 'partially_received', 'received'].includes(state);
          await tx`insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id, state,
                                                expected_at, drafted_by, approved_by, approved_at, sent_at, sent_via,
                                                place_of_supply_state_code, created_by, updated_by)
            values (${newId()}, ${E}, ${`RPTH/${newId()}`}, ${newId()}, ${newId()}, ${state}, ${expectedAt}, ${by},
                    ${approved ? by : null}, ${approved ? NOW : null}, ${sent ? NOW : null},
                    ${sent ? 'by_hand' : null}, '08', ${by}, ${by})`;
        }
      }),
    );
    const [after] = await as(gm, (c) => homeSlas(c, NOW));
    const n = (f: { count: number } | null | undefined) => f?.count ?? 0;
    expect(n(after?.reservationsLapsing) - n(before?.reservationsLapsing)).toBe(1);
    expect(Date.parse(after?.reservationsLapsing?.at ?? '')).toBeLessThanOrEqual(inside.getTime());
    // The same orders `purchaseOrderOverdue()` calls overdue, and no others.
    const overdue = orders.filter(([state, expectedAt]) =>
      purchaseOrderOverdue(state, expectedAt, NOW),
    );
    expect(overdue.map(([state]) => state)).toEqual(['approved', 'partially_received']);
    expect(n(after?.purchaseOrdersOverdue) - n(before?.purchaseOrdersOverdue)).toBe(2);
    // Overdue since the start of the day after the limit's last day, in India.
    const since = Date.parse(`${minus(5 - 1)}T00:00:00+05:30`);
    expect(Date.parse(after?.purchaseOrdersOverdue?.at ?? '')).toBeLessThanOrEqual(since);
  });

  it('counts dispatches ready above the e-way bill threshold with no e-way bill (D2)', async () => {
    const gm = data.people.general_manager;
    const [before] = await as(gm, (c) => homeSlas(c, NOW));
    const by = data.people.executive.id;
    const [orderId] = data.orders;
    if (orderId === undefined) throw new Error('no order');
    const threshold = Number(WORKSHOP_DEFAULTS.dispatch.ewayBillThresholdPaise / 100n);
    const readyAt = new Date(NOW.getTime() - 2 * 86_400_000);
    // Above the threshold with no bill (counted), above it with a bill, at the threshold, above it
    // but still being picked, and above it on its way.
    const dispatches: { state: string; value: number; bill: boolean }[] = [
      { state: 'ready', value: threshold + 1, bill: false },
      { state: 'ready', value: threshold + 1, bill: true },
      { state: 'ready', value: threshold, bill: false },
      { state: 'draft', value: threshold + 1, bill: false },
      { state: 'in_transit', value: threshold + 1, bill: false },
    ];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`select pg_advisory_xact_lock(hashtext('app.dispatch_no'), ${E})`;
        for (const d of dispatches) {
          const id = newId();
          ewayDispatches.push(id);
          await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id,
                                           state, state_changed_at, consignment_value, departed_at,
                                           created_by, updated_by)
            values (${id}, ${E},
                    (select coalesce(max(x.dispatch_no), 0) + 1 from dispatches x where x.entity_id = ${E}),
                    'delivery', ${orderId}, ${data.hub.id}, ${d.state}, ${readyAt},
                    ${d.state === 'draft' ? null : d.value}, ${d.state === 'in_transit' ? readyAt : null},
                    ${by}, ${by})`;
          if (d.bill) {
            await tx`insert into eway_bills (id, entity_id, dispatch_id, ewb_no, valid_from, valid_until,
                                             vehicle_no, linked_ref_type, linked_ref, recorded_by)
              values (${newId()}, ${E}, ${id}, ${'1'.repeat(12)}, ${readyAt},
                      ${new Date(NOW.getTime() + 86_400_000)}, 'RJ14AB1234', 'challan', 'RPT-1', ${by})`;
          }
        }
      }),
    );
    const [after] = await as(gm, (c) => homeSlas(c, NOW));
    const n = (f: { count: number } | null | undefined) => f?.count ?? 0;
    expect(n(after?.ewayBillsMissing) - n(before?.ewayBillsMissing)).toBe(1);
    expect(Date.parse(after?.ewayBillsMissing?.at ?? '')).toBeLessThanOrEqual(readyAt.getTime());
  });

  it('leaves out what the viewer’s grants do not read', async () => {
    const [lead] = await as(data.people.sales_team_lead, (c) => homeSlas(c, NOW));
    expect(lead?.reservationsLapsing).toBeNull();
    expect(lead?.purchaseOrdersOverdue).toBeNull();
    expect(lead?.ewayBillsMissing).toBeNull();
    expect(lead?.callbacksDue).not.toBeNull();
    const [store] = await as(data.people.inventory_manager, (c) => homeSlas(c, NOW));
    expect(store?.callbacksDue).toBeNull();
    expect(store?.quotesLapsing).toBeNull();
    expect(store?.purchaseOrdersOverdue).not.toBeNull();
  });
});
