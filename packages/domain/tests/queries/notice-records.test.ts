import { newId, type NoticeDto, type Principal, type StaffRoleKey } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  principalFor,
  testTag,
  tierId,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listNotices, listNoticesAcross } from '../../src/queries/notifications/notices';

// A notice names the record it is about and its customer or vendor (listNotices): the project, the
// dispatch and the purchase order by number, each under its own table's read policy, so a person
// told of a record they may not open reads neither its number nor whose it is. Companies 1 and 2
// each have a dealer's order with a project and a dispatch, a transfer between hubs and a purchase
// order. Every person here is this run's own and so is each notice.

const TAG = `n${testTag(18)}`;
const DISPATCH_NO = 1_000_000_000 + Math.floor(Math.random() * 900_000_000);
const COMPANIES = [1, 2] as const;

interface Rows {
  dealer: string;
  order: string;
  project: string;
  dispatch: string;
  transfer: string;
  purchaseOrder: string;
}
const rows = new Map<number, Rows>();
const of = (e: number): Rows => {
  const found = rows.get(e);
  if (found === undefined) throw new Error(`no rows in ${String(e)}`);
  return found;
};
let maker: string;

beforeAll(async () => {
  maker = (await createTestPrincipal('executive')).id;
  const [vendor, hub, hub2] = [newId(), newId(), newId()];
  await asMigrator(async (m) => {
    await m`insert into vendors (id, name, address_json, created_by)
      values (${vendor}, ${`${TAG} Pumps`}, '{"city": "Kherovan"}', ${maker})`;
    for (const [id, name] of [
      [hub, 'one'],
      [hub2, 'two'],
    ] as const) {
      await m`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by)
        values (${id}, ${`N-${TAG.slice(1, 8).toUpperCase()}-${name}`}, ${`Hub ${name} ${TAG}`}, 'godown', '08', '302001', ${maker})`;
    }
  });
  for (const e of COMPANIES) {
    const r: Rows = {
      dealer: newId(),
      order: newId(),
      project: newId(),
      dispatch: newId(),
      transfer: newId(),
      purchaseOrder: newId(),
    };
    rows.set(e, r);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into accounts (id, type, name, created_by)
          values (${r.dealer}, 'dealer', ${`${TAG} Dealer ${String(e)}`}, ${maker})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${newId()}, ${r.dealer}, ${e}, ${maker}, ${maker})`;
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                   place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                   round_off, grand_total, confirmed_at, confirmed_by, created_by)
          values (${r.order}, ${e}, ${`${TAG}/SO/${String(e)}`}, '2098-99', ${r.dealer}, 'dealer',
                  ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(), ${maker}, ${maker})`;
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                   scheme, flow, created_by)
          values (${r.project}, ${e}, ${`${TAG}/PRJ/${String(e)}`}, '2098-99', ${r.order}, ${r.dealer},
                  'farmer_pumps', 'none', 'standard', ${maker})`;
        await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id,
                   from_warehouse_id, state, departed_at, consignment_value, created_by)
          values (${r.dispatch}, ${e}, ${DISPATCH_NO + e}, 'delivery', ${r.order}, ${hub}, 'in_transit', now(), 1000, ${maker})`;
        await tx`insert into dispatches (id, entity_id, dispatch_no, kind, from_warehouse_id, to_warehouse_id,
                   state, departed_at, created_by)
          values (${r.transfer}, ${e}, ${DISPATCH_NO + 10 + e}, 'transfer', ${hub}, ${hub2}, 'in_transit', now(), ${maker})`;
        await tx`insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id, state,
                   drafted_by, place_of_supply_state_code, created_by)
          values (${r.purchaseOrder}, ${e}, ${`${TAG}/PO/${String(e)}`}, ${vendor}, ${hub}, 'draft', ${maker}, '08', ${maker})`;
      }),
    );
  }
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const mine = tx`select id from projects where created_by = ${maker}`;
      await tx`set local session_replication_role = replica`;
      await tx`delete from project_sla_alerts where project_id in (${mine})`;
      await tx`delete from project_milestones where project_id in (${mine})`;
      await tx`delete from project_assignments where project_id in (${mine})`;
      for (const table of [
        'dispatches',
        'projects',
        'sales_orders',
        'purchase_orders',
        'vendors',
        'warehouses',
      ]) {
        await tx`delete from ${tx(table)} where created_by = ${maker}`;
      }
    }),
  );
  await closeDb();
});

/** Puts one notice of each kind of record in front of a person, about the rows of `about`. */
async function tell(who: Principal, entityId: number, about = of(entityId)): Promise<void> {
  const rowsOf: [string, string, string, Record<string, string>][] = [
    ['visit_assigned', 'project', about.project, {}],
    ['project_step_late', 'project_sla_alert', newId(), { projectId: about.project }],
    ['eway_bill_lapsing', 'dispatch', about.dispatch, {}],
    ['eway_bill_lapsed', 'dispatch', about.transfer, {}],
    ['reorder_drafted', 'purchase_order', about.purchaseOrder, {}],
  ];
  await asMigrator(async (m) => {
    for (const [type, subject, id, payload] of rowsOf) {
      await m`insert into notifications (id, user_id, entity_id, type, subject_type, subject_id, payload_json, dedupe_key)
        values (${newId()}, ${who.id}, ${entityId}, ${type}, ${subject}, ${id},
                ${JSON.stringify(payload)}::text::jsonb, ${`${type}:${newId()}`})`;
    }
  });
}

/** What a notice says of its record, by the kind of notice; the empty parts left out. */
const said = (n: NoticeDto) =>
  Object.fromEntries(
    Object.entries({
      customer: n.customerName,
      project: n.projectNo,
      dispatch: n.dispatchNo,
      order: n.poNo,
      vendor: n.vendorName,
    }).filter(([, value]) => value !== null),
  );
const read = async (who: Principal, entityIds?: readonly number[]) => {
  const page = await asPrincipal(
    entityIds === undefined ? who : { ...who, entityIds: [...entityIds] },
    (ctx) => listNotices(ctx, { limit: 50 }),
  );
  return page.items;
};
const saidTo = async (who: Principal, entityId: number) =>
  Object.fromEntries(
    (await read(who)).filter((n) => n.entityId === entityId).map((n) => [n.type, said(n)]),
  );

const person = async (role: StaffRoleKey, entityIds: readonly number[]) =>
  principalFor(role, entityIds, { id: (await createTestPrincipal(role, entityIds)).id });

const whole = (e: number) => ({
  visit_assigned: { customer: `${TAG} Dealer ${String(e)}`, project: `${TAG}/PRJ/${String(e)}` },
  project_step_late: { customer: `${TAG} Dealer ${String(e)}`, project: `${TAG}/PRJ/${String(e)}` },
  eway_bill_lapsing: { customer: `${TAG} Dealer ${String(e)}`, dispatch: DISPATCH_NO + e },
  eway_bill_lapsed: { dispatch: DISPATCH_NO + 10 + e },
  reorder_drafted: { order: `${TAG}/PO/${String(e)}`, vendor: `${TAG} Pumps` },
});

describe('what a notice says of the record it is about', () => {
  it('names the number and the customer or the vendor to whoever reads the record', async () => {
    const manager = await person('general_manager', [1]);
    await tell(manager, 1);
    expect(await saidTo(manager, 1)).toEqual(whole(1));
  });

  it('names a dispatch’s customer to the Inventory Manager, who reads no order in full', async () => {
    const stock = await person('inventory_manager', [1]);
    await tell(stock, 1);
    const told = await saidTo(stock, 1);
    expect(told).toMatchObject({
      eway_bill_lapsing: { customer: `${TAG} Dealer 1`, dispatch: DISPATCH_NO + 1 },
      eway_bill_lapsed: { dispatch: DISPATCH_NO + 11 },
      reorder_drafted: { order: `${TAG}/PO/1`, vendor: `${TAG} Pumps` },
    });
    // They open no project, so its notice names neither the project nor whose it is.
    expect(told.visit_assigned).toEqual({});
    expect(told.project_step_late).toEqual({});
  });

  it('says nothing of a record its reader may not open', async () => {
    for (const role of ['hr_admin', 'tele_caller_cc', 'field_engineer'] as const) {
      const other = await person(role, [1]);
      await tell(other, 1);
      expect(await saidTo(other, 1), role).toEqual({
        visit_assigned: {},
        project_step_late: {},
        eway_bill_lapsing: {},
        eway_bill_lapsed: {},
        reorder_drafted: {},
      });
    }
  });

  it('names a Field Engineer their own project once they are on it', async () => {
    const engineer = await person('field_engineer', [1]);
    await tell(engineer, 1);
    await asMigrator(
      (m) => m`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        values (${newId()}, 1, ${of(1).project}, ${engineer.id}, ${maker})`,
    );
    const told = await saidTo(engineer, 1);
    expect(told.visit_assigned).toMatchObject({ project: `${TAG}/PRJ/1` });
    expect(told.reorder_drafted).toEqual({});
  });

  it('names nothing of another company’s record, whatever a notice points at', async () => {
    const both = await person('general_manager', [1, 2]);
    // A notice of company 1 about company 2's rows, as no worker writes one.
    await tell(both, 1, of(2));
    expect(await saidTo(both, 1)).toEqual({
      visit_assigned: {},
      project_step_late: {},
      eway_bill_lapsing: {},
      eway_bill_lapsed: {},
      reorder_drafted: {},
    });
  });

  it('names each company’s own in a request for several, and one company’s alone in one', async () => {
    const both = await person('general_manager', [1, 2]);
    await tell(both, 1);
    await tell(both, 2);
    expect(await saidTo(both, 1)).toEqual(whole(1));
    expect(await saidTo(both, 2)).toEqual(whole(2));
    const one = await read(both, [2]);
    expect(new Set(one.map((n) => n.entityId))).toEqual(new Set([2]));
    expect(Object.fromEntries(one.map((n) => [n.type, said(n)]))).toEqual(whole(2));
  });

  it('asks of a late step only while it is to be done, on a project in progress (D2)', async () => {
    const manager = await person('general_manager', [1]);
    const [step, alert] = [newId(), newId()];
    const { project } = of(1);
    const set = (write: Parameters<typeof asMigrator>[0]) =>
      asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await write(tx as unknown as Parameters<typeof write>[0]);
        }),
      );
    await set(async (m) => {
      await m`insert into project_milestones (id, entity_id, project_id, position, key)
        values (${step}, 1, ${project}, 1, 'survey')`;
      await m`insert into project_sla_alerts (id, entity_id, project_id, milestone_id, recipient_id, days_late, created_by)
        values (${alert}, 1, ${project}, ${step}, ${manager.id}, 3, ${maker})`;
      await m`insert into notifications (id, user_id, entity_id, type, subject_type, subject_id, payload_json, dedupe_key)
        values (${newId()}, ${manager.id}, 1, 'project_step_late', 'project_sla_alert', ${alert},
                ${JSON.stringify({ projectId: project })}::text::jsonb, ${`project_step_late:${newId()}`})`;
    });
    const asks = async () => (await read(manager)).map((n) => n.alertOpen);
    expect(await asks()).toEqual([true]);
    await set(
      (m) =>
        m`update projects set state = 'on_hold', hold_reason = 'Site not ready' where id = ${project}`,
    );
    expect(await asks()).toEqual([false]);
    await set(
      (m) => m`update projects set state = 'active', hold_reason = null where id = ${project}`,
    );
    await set(
      (m) => m`update project_milestones set state = 'done', done_at = now(), done_by = ${maker}
                where id = ${step}`,
    );
    expect(await asks()).toEqual([false]);
    await set(
      (m) => m`update project_milestones set state = 'open', done_at = null, done_by = null
                where id = ${step}`,
    );
    expect(await asks()).toEqual([true]);
    await set(
      (m) => m`update project_sla_alerts set dismissed_at = now(), dismissed_by = ${manager.id},
                      dismiss_reason = 'in_hand' where id = ${alert}`,
    );
    expect(await asks()).toEqual([false]);
  });

  it('gives no name for a customer whose data was erased (D3)', async () => {
    const [manager, stock] = [
      await person('general_manager', [1]),
      await person('inventory_manager', [1]),
    ];
    const { dealer, dispatch } = of(1);
    await tell(manager, 1);
    await tell(stock, 1);
    const erase = (name: string) =>
      asMigrator((m) => m`update accounts set name = ${name} where id = ${dealer}`);
    await erase('');
    try {
      for (const who of [manager, stock]) {
        const told = await read(who);
        expect(told.map((n) => n.customerName)).toEqual(told.map(() => null));
        expect(told.find((n) => n.subjectId === dispatch)?.dispatchNo).toBe(DISPATCH_NO + 1);
      }
    } finally {
      await erase(`${TAG} Dealer 1`);
    }
  });

  it('names a team lead of two companies the customer and the order of their own team alone', async () => {
    const teams = await Promise.all(
      COMPANIES.map(async (e) => ({ entityId: e, teamId: await createTestTeam(e, TAG) })),
    );
    const lead: Principal = {
      ...(await person('sales_team_lead', COMPANIES)),
      entityTeams: teams,
    };
    await asMigrator(
      (
        m,
      ) => m`insert into notifications (id, user_id, entity_id, type, subject_type, subject_id, payload_json, dedupe_key)
        values (${newId()}, ${lead.id}, 1, 'reservation_expiring', 'sales_order', ${of(1).order},
                ${JSON.stringify({ accountId: of(1).dealer })}::text::jsonb, ${`reservation_expiring:${newId()}`})`,
    );
    const across = async () =>
      (
        await listNoticesAcross(
          lead,
          (scope, fn) =>
            asPrincipal(
              scope.entityIds === undefined
                ? lead
                : {
                    ...lead,
                    entityIds: [...scope.entityIds],
                    teamId: teams.find((t) => t.entityId === scope.entityIds?.[0])?.teamId,
                  },
              fn,
            ),
          { limit: 10 },
        )
      ).items.map((n) => [n.customerName, n.orderNo]);
    expect(await across()).toEqual([[null, null]]);
    await asMigrator(
      (m) => m`update account_entities set team_id = ${teams[0]?.teamId ?? ''}
                where account_id = ${of(1).dealer} and entity_id = 1`,
    );
    expect(await across()).toEqual([[`${TAG} Dealer 1`, `${TAG}/SO/1`]]);
    // Their own customer, whose data was erased, has no name in the whole request either (D3): the
    // empty one would be drawn as an empty line.
    const own = (name: string, owner: string) =>
      asMigrator(async (m) => {
        await m`update accounts set name = ${name} where id = ${of(1).dealer}`;
        await m`update account_entities set owner_id = ${owner}
                 where account_id = ${of(1).dealer} and entity_id = 1`;
      });
    await own('', lead.id);
    try {
      expect(await across()).toEqual([[null, `${TAG}/SO/1`]]);
    } finally {
      await own(`${TAG} Dealer 1`, maker);
    }
  });
});
