import { newId, type OrderCancelEndsDto, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  testTag,
  tierId,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readOrderCancelEnds } from '../../src/queries/sales/order-cancel-ends';

// What the question before a cancellation says that ends with this order. The rows are inserted as
// they stand: confirming, reserving and booking have suites of their own.
const FY = '2095-96';
const E = 1;
const tag = testTag(8).toUpperCase();
const HOUR = 3_600_000;
const inHours = (n: number) => new Date(Date.now() + n * HOUR).toISOString();
const first = inHours(20);

/** One pump held and a visit tomorrow; work begun; finished; and nothing at all beside it. */
const orders = { full: newId(), begun: newId(), finished: newId(), bare: newId() };
const projects = { full: newId(), begun: newId(), finished: newId() };
let exec: Principal;
let gm: Principal;

const clean = () =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const mine = tx`select id from sales_orders where fy = ${FY}`;
      const theirs = tx`select id from projects where sales_order_id in (${mine})`;
      await tx`delete from schedule_slots where project_id in (${theirs})`;
      await tx`delete from project_milestones where project_id in (${theirs})`;
      await tx`delete from projects where sales_order_id in (${mine})`;
      await tx`delete from reservations where sales_order_id in (${mine})`;
      await tx`delete from commission_accruals where sales_order_id in (${mine})`;
      await tx`delete from sales_orders where fy = ${FY}`;
    }),
  );

beforeAll(async () => {
  await clean();
  exec = await createTestPrincipal('executive');
  gm = await createTestPrincipal('general_manager', [E]);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const account = newId();
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', ${`${tag} customer`}, ${exec.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${account}, ${E}, ${exec.id}, ${exec.id})`;
      for (const [name, id] of Object.entries(orders)) {
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
            place_of_supply_state, supply_kind, state, confirmed_at, confirmed_by, subtotal, cgst, sgst, igst,
            tax_total, round_off, grand_total, created_by)
          values (${id}, ${E}, ${`${tag}/${name}`}, ${FY}, ${account}, 'farm', ${tierId('dealer')}, '08', 'intra',
            'confirmed', now(), ${exec.id}, 100, 0, 0, 0, 0, 0, 100, ${exec.id})`;
      }
      const item = async (name: string, unit: string) => {
        const id = newId();
        await tx`insert into items (id, sku, name, category, hsn, unit)
          values (${id}, ${`${tag}-${name}`}, ${`${tag} ${name}`}, 'other', '8544', ${unit})`;
        return id;
      };
      const hold = (id: string, qty: string, state = 'active') =>
        tx`insert into reservations (id, entity_id, sales_order_id, sales_order_line_id, item_id, warehouse_id,
            bin_id, qty, state, expires_at, release_kind, created_by)
          values (${newId()}, ${E}, ${orders.full}, ${newId()}, ${id}, ${newId()}, ${newId()}, ${qty}, ${state},
            ${inHours(48)}, ${state === 'released' ? 'moved' : null}, ${exec.id})`;
      const [a, b, c, dd] = [
        await item('A pump', 'nos'),
        await item('B cable', 'metre'),
        await item('C panel', 'nos'),
        await item('D clamp', 'nos'),
      ];
      await hold(a, '1');
      // Of two hubs, one sum; and what was released is not held.
      await hold(b, '2.5');
      await hold(b, '10');
      await hold(c, '4');
      await hold(c, '9', 'released');
      await hold(dd, '2');
      const project = async (key: keyof typeof projects, state: string, done: boolean) => {
        const step = newId();
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment, scheme,
            flow, state, owner_id, created_by)
          values (${projects[key]}, ${E}, ${`${tag}/P/${key}`}, ${FY}, ${orders[key]}, ${account}, 'farmer_pumps',
            'none', 'standard', ${state}, ${exec.id}, ${exec.id})`;
        await tx`insert into project_milestones (id, entity_id, project_id, position, key, state, done_at, done_by)
          values (${step}, ${E}, ${projects[key]}, 1, 'install', ${done ? 'done' : 'open'},
            ${done ? inHours(-2) : null}, ${done ? exec.id : null})`;
        return step;
      };
      const visit = (projectId: string, step: string, at: string, state: string) =>
        tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at, ends_at,
            state, confirmed_at, confirmed_by, cancel_reason, proposed_by, created_by)
          values (${newId()}, ${E}, ${projectId}, ${step}, ${exec.id}, ${at}, ${at}::timestamptz + interval '1 hour',
            ${state}, ${state === 'confirmed' ? first : null}, ${state === 'confirmed' ? exec.id : null},
            ${state === 'cancelled' ? 'Rain' : null}, ${exec.id}, ${exec.id})`;
      const step = await project('full', 'active', false);
      await visit(projects.full, step, inHours(70), 'proposed');
      await visit(projects.full, step, first, 'confirmed');
      await visit(projects.full, step, inHours(-5), 'confirmed');
      await visit(projects.full, step, inHours(90), 'cancelled');
      const begun = await project('begun', 'active', true);
      await visit(projects.begun, begun, first, 'confirmed');
      await project('finished', 'completed', true);
      await tx`insert into commission_accruals (id, entity_id, partner_id, opportunity_id, sales_order_id,
          commission_rule_id, basis, rate, measure, amount, created_by)
        values (${newId()}, ${E}, ${newId()}, ${newId()}, ${orders.full}, ${newId()}, 'fixed', 1, 1, 1, ${exec.id})`;
    }),
  );
});

afterAll(async () => {
  await clean();
  await closeDb();
});

const read = (who: Principal, orderId: string, entityId = E): Promise<OrderCancelEndsDto> =>
  asPrincipal(who, (ctx) => readOrderCancelEnds(ctx, { entityId, orderId }));
const without = (who: Principal, ...keys: string[]): Principal => ({
  ...who,
  permissions: who.permissions.filter((p) => !keys.includes(p.key)),
});

describe('what ends with an order when it is cancelled', () => {
  it('is what this order has: the stock held, its project and the visits still to come', async () => {
    expect(await read(exec, orders.full)).toEqual({
      stock: {
        items: [
          { name: `${tag} A pump`, unit: 'nos', qty: '1.000' },
          { name: `${tag} B cable`, unit: 'metre', qty: '12.500' },
          { name: `${tag} C panel`, unit: 'nos', qty: '4.000' },
        ],
        count: 4,
      },
      project: {
        id: projects.full,
        projectNo: `${tag}/P/full`,
        becomes: 'cancelled',
        visits: { count: 2, confirmed: 1, first },
      },
      commission: true,
    });
  });

  it('is nothing of what it has not', async () => {
    expect(await read(exec, orders.bare)).toEqual({
      stock: { items: [], count: 0 },
      project: 'none',
      commission: false,
    });
  });

  it('is not a project on which work has begun, nor its visits', async () => {
    const none = { count: 0, confirmed: 0, first: null };
    expect((await read(gm, orders.begun)).project).toMatchObject({ becomes: 'kept', visits: none });
    expect((await read(gm, orders.finished)).project).toMatchObject({ becomes: 'finished' });
  });

  it('says of each part what the reader’s own rights open, and null of the rest', async () => {
    // The commission is the Executive's and Accounts' to read, and not the General Manager's.
    expect(await read(gm, orders.full)).toMatchObject({ stock: { count: 4 }, commission: null });
    expect(await read(without(gm, 'inventory.stock.read', 'projects.read'), orders.full)).toEqual({
      stock: null,
      project: null,
      commission: null,
    });
  });

  it('is refused to whoever may not cancel, of another company, and to an assistant', async () => {
    for (const role of ['accounts', 'tele_caller_lc', 'store_manager'] as const) {
      const who = await createTestPrincipal(role, [E]);
      await expect(read(who, orders.full), role).rejects.toMatchObject({ code: 'forbidden' });
    }
    const elsewhere = await createTestPrincipal('general_manager', [2]);
    await expect(read(elsewhere, orders.full)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(read(elsewhere, orders.full, 2)).rejects.toMatchObject({ code: 'not_found' });
    await expect(read(principalFor('agent:chief', [E]), orders.full)).rejects.toMatchObject({
      code: 'forbidden',
    });
  });
});
