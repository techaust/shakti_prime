import { newId, ORDER_VIEWS, type OrderView, type Principal } from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestVoicePrincipal,
  tierId,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { homeCredit } from '../../src/queries/home/home';
import { listOrderView } from '../../src/queries/sales/order-views';

// The views of /orders. The rows are inserted as they stand (their making has its own suites),
// named by the fy they carry; the counts of a view are checked against its own list.
const FY = '2095-96';

const ids: Record<string, string> = {};
let maker: Principal;
let lead: Principal;
let teams: Record<'one' | 'two', string>;

const HELD_AT = '2026-11-03T06:00:00.000Z';
const CONFIRMED_AT = '2026-11-04T06:00:00.000Z';
const READY_AT = '2026-11-05T06:00:00.000Z';
const MADE_AT = '2026-11-02T06:00:00.000Z';

interface Made {
  name: string;
  who: Principal;
  teamId: string;
  entityId?: number;
  state?: string;
  held?: boolean;
  /** The state of its payment due before dispatch. */
  payment?: 'pending' | 'paid';
  loan?: 'applied' | 'sanctioned' | 'rejected';
  backordered?: number;
  dispatch?: 'draft' | 'ready' | 'in_transit';
  customer?: string;
  /** Made of an accepted quote of this lead's customer, not a dealer's own order. */
  ofLead?: boolean;
}

async function order(made: Made): Promise<void> {
  const { name, who, entityId = 1, state = 'confirmed', held = false } = made;
  const id = newId();
  const account = newId();
  const leadId = made.ofLead === true ? newId() : null;
  const type = made.ofLead === true ? 'farm' : 'dealer';
  const confirmed = !['draft', 'cancelled'].includes(state);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, ${type}, ${made.customer ?? 'Order views customer'}, ${who.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${newId()}, ${account}, ${entityId}, ${who.id}, ${made.teamId}, ${who.id})`;
      if (leadId !== null) {
        await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id, state, created_by)
          select ${leadId}, ${entityId}, ${account}, p.id,
                 (select s.id from pipeline_stages s where s.pipeline_id = p.id order by s.position limit 1),
                 ${who.id}, ${made.teamId}, 'won', ${who.id}
            from pipelines p where p.key = 'farmer_pumps' and p.entity_id is null`;
      }
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, account_type,
                 tier_id, place_of_supply_state, supply_kind, state, state_changed_at, confirmed_at, confirmed_by,
                 credit_held_at, credit_hold_reason, credit_hold_json, cancel_reason,
                 subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by, created_at)
        values (${id}, ${entityId}, ${`VIEWS/SO/${name}`}, ${FY}, ${leadId === null ? null : newId()}, ${leadId},
                ${account}, ${type}, ${tierId('dealer')}, '08', 'intra', ${state}, ${MADE_AT},
                ${confirmed ? CONFIRMED_AT : null}, ${confirmed ? who.id : null},
                ${held ? HELD_AT : null}, ${held ? 'credit_limit_missing' : null}, ${held ? tx.json({}) : null},
                ${state === 'cancelled' ? 'Not wanted' : null}, 100, 0, 0, 0, 0, 0, 100, ${who.id}, ${MADE_AT})`;
      if (made.backordered !== undefined) {
        await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku, description,
                   unit, qty, unit_price, taxable_value, cgst, sgst, igst, tax_rate_id, tax_rate_pct, line_total, qty_backordered)
          values (${newId()}, ${entityId}, ${id}, 1, ${newId()}, 'SKU', 'One pump', 'nos', 2, 0, 0, 0, 0, 0,
                  ${newId()}, 0, 0, ${made.backordered})`;
      }
      const paid = made.payment !== 'pending';
      await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount, paid_amount,
                 due_rule, state, created_by)
        values (${newId()}, ${entityId}, ${id}, 1, 'before', 'Before dispatch', 100, ${paid ? 100 : 0},
                'before_dispatch', ${paid ? 'paid' : 'pending'}, ${who.id})`;
      if (made.loan !== undefined) {
        const sanctioned = made.loan === 'sanctioned';
        await tx`insert into customer_loans (id, entity_id, account_id, sales_order_id, lender_name, reference, amount, state,
                   gates_json, sanctioned_amount, sanctioned_at, rejected_reason, created_by)
          values (${newId()}, ${entityId}, ${account}, ${id}, 'Order views bank', 'LOAN-REF-77', 98765, ${made.loan},
                  ${tx.json({ dispatch: 'sanctioned' })}, ${sanctioned ? 98765 : null}, ${sanctioned ? MADE_AT : null},
                  ${made.loan === 'rejected' ? 'Papers' : null}, ${who.id})`;
      }
      if (made.dispatch !== undefined) {
        await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id, state,
                   state_changed_at, consignment_value, departed_at, created_by)
          values (${newId()}, ${entityId}, ${900_000 + Object.keys(ids).length}, 'delivery', ${id}, ${newId()},
                  ${made.dispatch}, ${READY_AT}, ${made.dispatch === 'draft' ? null : 100},
                  ${made.dispatch === 'in_transit' ? READY_AT : null}, ${who.id})`;
      }
    }),
  );
  ids[name] = id;
}

const removeRows = () =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const mine = tx`select id from sales_orders where fy = ${FY}`;
      await tx`delete from dispatches where sales_order_id in (${mine})`;
      await tx`delete from customer_loans where sales_order_id in (${mine})`;
      await tx`delete from payment_milestones where sales_order_id in (${mine})`;
      await tx`delete from sales_order_lines where sales_order_id in (${mine})`;
      await tx`delete from sales_orders where fy = ${FY}`;
    }),
  );

beforeAll(async () => {
  await removeRows();
  teams = {
    one: await createTestTeam(1, 'order views team 1'),
    two: await createTestTeam(2, 'order views team 2'),
  };
  maker = await createTestPrincipal('tele_caller_lc', [1], { teamId: teams.one });
  lead = await createTestPrincipal('sales_team_lead', [1, 2], {
    entityTeams: [
      { entityId: 1, teamId: teams.one },
      { entityId: 2, teamId: teams.two },
    ],
  });
  const mine = { who: maker, teamId: teams.one };
  await order({ ...mine, name: 'draft', state: 'draft', ofLead: true });
  await order({ ...mine, name: 'held', state: 'draft', held: true });
  await order({ ...mine, name: 'pays', payment: 'pending', backordered: 1, loan: 'applied' });
  await order({ ...mine, name: 'loan', loan: 'applied', backordered: 1, ofLead: true });
  await order({ ...mine, name: 'loanRefused', loan: 'rejected' });
  await order({ ...mine, name: 'short', backordered: 1, dispatch: 'ready' });
  await order({ ...mine, name: 'ready', state: 'partially_dispatched', dispatch: 'ready' });
  await order({ ...mine, name: 'moving', backordered: 0, loan: 'sanctioned' });
  await order({ ...mine, name: 'left', state: 'partially_dispatched', dispatch: 'in_transit' });
  await order({ ...mine, name: 'dispatched', state: 'dispatched', payment: 'pending' });
  await order({ ...mine, name: 'invoiced', state: 'invoiced' });
  await order({ ...mine, name: 'closed', state: 'closed', ofLead: true });
  // A hold it once had is not one now.
  await order({ ...mine, name: 'cancelled', state: 'cancelled', held: true });
  const other = await createTestTeam(1, 'order views other team');
  await order({
    name: 'colleague',
    who: await createTestPrincipal('tele_caller_lc', [1], { teamId: other }),
    teamId: other,
    state: 'draft',
    held: true,
    customer: 'Order views Gopalkundram',
  });
  await order({
    name: 'second',
    who: await createTestPrincipal('tele_caller_lc', [2], { teamId: teams.two }),
    entityId: 2,
    teamId: teams.two,
    state: 'draft',
    customer: 'Order views Gopalkund Stores',
  });
});

afterAll(async () => {
  await removeRows();
  await closeDb();
});

/** Every page of a view, with the names of this file's rows and the counts of the first page. */
async function view(who: Principal, name: OrderView, options: object = {}) {
  const read = (cursor?: string) =>
    listOrderView(who, (scope, fn) => withRequestContext(who, scope, fn), {
      view: name,
      limit: 100,
      ...options,
      ...(cursor === undefined ? {} : { cursor }),
    });
  const first = await read();
  const rows = [...first.items];
  let cursor = first.nextCursor;
  while (cursor !== null) {
    const next = await read(cursor);
    expect(next.counts).toBeNull();
    rows.push(...next.items);
    cursor = next.nextCursor;
  }
  expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
  const named = (id: string) => Object.keys(ids).filter((n) => ids[n] === id);
  return {
    page: first,
    rows,
    counts: first.counts,
    names: rows.flatMap((r) => named(r.id)).sort(),
    waits: Object.fromEntries(rows.flatMap((r) => named(r.id).map((n) => [n, r.wait]))),
  };
}

const ATTENTION = ['draft', 'held', 'loan', 'loanRefused', 'pays', 'ready', 'short'];

describe('the views of the orders list', () => {
  it('say what each order waits for, the first that holds, and since when', async () => {
    const { rows, names, waits } = await view(maker, 'attention');
    expect(names).toEqual(ATTENTION);
    expect(waits).toEqual({
      draft: 'confirmation',
      held: 'credit',
      pays: 'payment',
      loan: 'loan',
      loanRefused: 'loan',
      short: 'stock',
      ready: 'ready',
    });
    const since = (name: string) => rows.find((r) => r.id === ids[name])?.since;
    expect(since('draft')).toBe(MADE_AT);
    expect(since('held')).toBe(HELD_AT);
    for (const name of ['pays', 'loan', 'loanRefused', 'short']) {
      expect(since(name), name).toBe(CONFIRMED_AT);
    }
    expect(since('ready')).toBe(READY_AT);
  });

  it('put every other order on the way, among the delivered or in all', async () => {
    const onTheWay = await view(maker, 'on_the_way');
    expect(onTheWay.names).toEqual(['left', 'moving']);
    expect(onTheWay.rows.map((r) => [r.wait, r.since])).toEqual([
      [null, null],
      [null, null],
    ]);
    expect((await view(maker, 'delivered')).names).toEqual(['closed', 'dispatched', 'invoiced']);
    const all = await view(maker, 'all');
    expect(all.names).toHaveLength(13);
    expect(all.waits.cancelled).toBeNull();
    expect(all.waits.dispatched).toBeNull();
    expect((await view(maker, 'all', { state: 'cancelled' })).names).toEqual(['cancelled']);
  });

  it('count as many as they list, for each reader over what they read', async () => {
    const exec = await createTestPrincipal('executive');
    const readers: [Principal, string[], number][] = [
      [maker, ATTENTION, 2],
      [lead, [...ATTENTION, 'second'].sort(), 3],
      [exec, [...ATTENTION, 'colleague', 'second'].sort(), 7],
      [await createTestPrincipal('general_manager', [1]), [...ATTENTION, 'colleague'].sort(), 100],
      [await createTestPrincipal('accounts', [2]), ['second'], 100],
      [await createTestPrincipal('project_manager', [2]), ['second'], 100],
    ];
    for (const [who, attention, limit] of readers) {
      expect((await view(who, 'attention', { limit })).names).toEqual(attention);
      const { counts } = await view(who, 'all');
      for (const name of ORDER_VIEWS) {
        expect(counts?.[name], name).toBe((await view(who, name)).rows.length);
      }
    }
  });

  it('count for Held for credit what Home counts', async () => {
    const exec = await createTestPrincipal('executive');
    const home = await withRequestContext(exec, {}, (ctx) => homeCredit(ctx));
    for (const entityId of [1, 2]) {
      const held = await view(exec, 'attention', { heldForCredit: true, entityId });
      expect(held.counts?.attention).toBe(held.rows.length);
      expect(held.rows.every((r) => r.wait === 'credit')).toBe(true);
      expect(home.find((h) => h.entityId === entityId)?.heldOrders).toBe(held.rows.length);
    }
    expect((await view(exec, 'attention', { heldForCredit: true, entityId: 1 })).names).toEqual([
      'colleague',
      'held',
    ]);
  });

  it('never name the lender, the loan’s amount or its reference', async () => {
    const { page } = await view(maker, 'attention');
    expect(JSON.stringify(page)).not.toMatch(/98765|LOAN-REF|bank|loanId/);
    expect(Object.keys(page.items[0] ?? {}).sort()).toEqual([
      'createdAt',
      'customerName',
      'entityId',
      'grandTotal',
      'id',
      'madeByName',
      'since',
      'soNo',
      'state',
      'wait',
    ]);
  });

  it('say nothing of payments to a reader the payment gate does not answer', async () => {
    // A store manager who owns the same customers: the gate refuses them, so the next wait shows.
    const store = await createTestPrincipal('store_manager', [1], { teamId: teams.one });
    const caller = await createTestPrincipal('tele_caller_cc', [1], { teamId: teams.one });
    for (const who of [store, caller]) {
      await asMigrator(
        (m) => m`update account_entities set owner_id = ${who.id}
                  where account_id = (select account_id from sales_orders where id = ${ids.pays ?? ''})`,
      );
      const page = await view(who, 'attention');
      expect(page.waits).toEqual({ pays: 'loan' });
      expect(page.page.paymentsKnown).toBe(false);
      expect(page.counts).toEqual({ attention: 1, on_the_way: 0, delivered: 0, all: 1 });
    }
    await asMigrator(
      (m) => m`update account_entities set owner_id = ${maker.id}
                where account_id = (select account_id from sales_orders where id = ${ids.pays ?? ''})`,
    );
    expect((await view(maker, 'attention')).page.paymentsKnown).toBe(true);
  });

  it('are searched by the customer’s name or the number, and kept to one maker', async () => {
    const exec = await createTestPrincipal('executive');
    const named = await view(exec, 'attention', { q: 'gopalkund' });
    expect(named.names).toEqual(['colleague', 'second']);
    expect(named.counts).toEqual({ attention: 2, on_the_way: 0, delivered: 0, all: 2 });
    expect(named.page.searchCapped).toBe(false);
    expect((await view(exec, 'all', { q: 'views/so/invoiced' })).names).toEqual(['invoiced']);
    expect((await view(exec, 'all', { q: 'inv_iced' })).names).toEqual([]);
    expect((await view(maker, 'all', { q: 'gopalkund' })).names).toEqual([]);
    expect((await view(maker, 'all', { q: 'views/so/colleague' })).names).toEqual([]);
    expect((await view(exec, 'attention', { madeBy: maker.id })).names).toEqual(ATTENTION);
    expect((await view(lead, 'attention', { entityId: 2 })).names).toEqual(['second']);
  });

  it('refuse a company outside the request, and whoever reads no order’s amounts', async () => {
    await expect(view(maker, 'all', { entityId: 2 })).rejects.toMatchObject({ code: 'forbidden' });
    for (const role of ['inventory_manager', 'hr_admin'] as const) {
      const who = await createTestPrincipal(role, [1]);
      await expect(view(who, 'all'), role).rejects.toMatchObject({ code: 'forbidden' });
    }
    await expect(
      view(await createTestVoicePrincipal('executive', [1]), 'all'),
    ).rejects.toMatchObject({ details: { reason: 'people_only' } });
  });
});
