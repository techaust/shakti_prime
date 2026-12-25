import {
  AGENT_PRINCIPAL_IDS,
  newId,
  type DispatchChangedDto,
  type Principal,
  type ScheduleSlotDto,
  type SurveyDto,
} from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  principalFor,
  withoutIds,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { beginUpload } from '../../src/commands/files/begin-upload';
import { arriveDispatch } from '../../src/commands/inventory/dispatch-arrive';
import {
  createDispatch,
  deliverDispatch,
  departDispatch,
  pickDispatch,
  readyDispatch,
} from '../../src/commands/inventory/dispatch';
import { dispatchRefusal } from '../../src/commands/inventory/dispatch-shared';
import { signHandover } from '../../src/commands/projects/handover-sign';
import { confirmSlot, moveSlot, proposeSlot } from '../../src/commands/projects/schedule-slots';
import { saveSurvey, submitSurvey } from '../../src/commands/projects/survey';
import { addSurveyPhoto, removeSurveyPhoto } from '../../src/commands/projects/survey-photos';
import { confirmSalesOrder } from '../../src/commands/sales/confirm-order';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { readJobDispatches } from '../../src/queries/inventory/job-dispatches';
import {
  readArrivalRecord,
  readHandoverSignature,
  readPhotoCaptures,
  readProjectSurvey,
} from '../../src/queries/projects/field-records';
import { stockMove } from '../../src/stock/move';
import { reservationFixture, type ReservationFixture } from '../stock/reservation-fixture';
import { stockFixture, type StockFixture } from '../stock/stock-fixture';
import { asShownNow } from '../schedule-shown';

afterAll(closeDb);

/**
 * F3 field jobs in the app (docs/03-roadmap-appendix/phase4.md §8.4, docs/runs/phase4/
 * f3-field-jobs.md): the engineer's arrival of their own job's delivery (`inventory.dispatch.arrive`,
 * by the command and by a direct call of `app.dispatch_arrive()`), refused to everyone else; the
 * office's delivery as before; the engineer's view of their job's material with no value or cost;
 * a confirmed visit's engineer put on the project; the survey merged field by field, submitted once
 * every field is answered, with its photos (one tagged `site_photos` meets J3's requirement); the
 * customer's signature at handover; and a field photo's place and time kept at upload. Company 2;
 * company 3 is the other one.
 */

const E = 2;
const OTHER = 3;
const PIN = '302044';
let s: StockFixture;
let f: ReservationFixture;
let exec: Principal;
let manager: Principal;
let pm: Principal;
let lc: Principal;
let eng: Principal;
let eng2: Principal;
let stranger: Principal;
let engOther: Principal;
const orchestrator = (): Principal =>
  principalFor('agent:orchestrator', [E], { id: AGENT_PRINCIPAL_IDS['agent:orchestrator'] });

function run<T = DispatchChangedDto>(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
  idempotencyKey?: string,
): Promise<T> {
  return asPrincipal(
    principal,
    async (context) =>
      (await runCommand(
        command,
        { context, audit, outbox, ...(idempotencyKey === undefined ? {} : { idempotencyKey }) },
        await asShownNow(command, input),
      )) as T,
  );
}

/** A definer called directly, as a person's own transaction would, its refusal as a domain error. */
function direct(principal: Principal, query: ReturnType<typeof sql>): Promise<unknown> {
  return asPrincipal(principal, async ({ tx }) => {
    try {
      return await tx.execute(query);
    } catch (e) {
      throw dispatchRefusal(e) ?? e;
    }
  });
}

/** A person of the role with a real user row in the companies given. */
async function person(
  role: 'field_engineer' | 'project_manager' | 'inventory_manager',
  entities: number[] = [E],
): Promise<Principal> {
  const user = await createTestUser(
    entities.map((entityId) => ({ entityId, roleKey: role })),
    { name: `field jobs suite ${role}` },
  );
  return principalFor(role, entities, { id: user.id });
}

let seq = 0;

/** A file of the purpose the person uploaded, its checks passed (`ready`) unless said. */
async function file(
  by: Principal,
  purpose: 'arrival_photo' | 'survey_photo' | 'signature',
  entityId = E,
  status: 'ready' | 'scanning' | 'pending' | 'rejected' = 'ready',
): Promise<string> {
  const id = newId();
  await asMigrator(
    (
      m,
    ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                status, created_by)
      values (${id}, ${entityId}, ${purpose}, 'test', ${`test/${id}`}, 'site.jpg',
              ${purpose === 'signature' ? 'image/png' : 'image/jpeg'}, 1, ${'c'.repeat(64)}, ${status},
              ${by.id})`,
  );
  return id;
}

/** F4's rule for a file named in a command: its upload completed and its checks did not refuse it. */
const UNUSABLE = ['pending', 'rejected'] as const;

/** A tracked pump of this run with a 12-month warranty, one serial in stock. */
async function pumpInStock(): Promise<{ itemId: string; serialNo: string }> {
  const itemId = newId();
  seq += 1;
  const serialNo = `F3-${f.tag}-${String(seq)}`;
  await asMigrator(
    (m) => m`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, is_active,
                                is_stocked, warranty_months)
      values (${itemId}, ${`F3-${f.tag}-${String(seq)}`}, ${`Field pump ${f.tag} ${String(seq)}`},
              'pump', '8413', 'nos', true, true, true, 12)`,
  );
  await asPrincipal(manager, ({ tx }) =>
    stockMove(tx, [
      {
        reason: 'adjust_gain',
        entityId: E,
        itemId,
        toBinId: s.binA,
        qty: '1',
        serialNo,
        unitCost: '5000.00',
      },
    ]),
  );
  return { itemId, serialNo };
}

/**
 * A confirmed order of the fixture's customer for one pump, with nothing due before dispatch, and
 * its project with the default steps, run by the Project Manager, the engineer on it.
 */
async function orderAndProject(itemId: string): Promise<{ orderId: string; projectId: string }> {
  const orderId = newId();
  const lineId = newId();
  const projectId = newId();
  const n = (seq += 1);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id, tier_id,
                 place_of_supply_state, supply_kind, subtotal, cgst, sgst, igst, tax_total, round_off,
                 grand_total, created_by)
        values (${orderId}, ${E}, ${`F3${f.tag}/${String(n)}`}, '2098-99', ${f.account}, 'farm',
                ${f.site}, ${f.tierId}, '08', 'intra', 9000, 0, 0, 0, 0, 0, 9000, ${lc.id})`;
      await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku,
                 description, unit, qty, unit_price, hsn, tax_rate_id, tax_rate_pct, taxable_value, cgst,
                 sgst, igst, line_total)
        values (${lineId}, ${E}, ${orderId}, 1, ${itemId}, ${`F3L-${f.tag}`}, 'field jobs test line', 'nos',
                1, 0, '8413', ${f.taxRate}, 12.00, 9000, 0, 0, 0, 9000)`;
    }),
  );
  const out = await run<{ outcome: string }>(lc, confirmSalesOrder, { entityId: E, orderId });
  expect(out.outcome).toBe('confirmed');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                                               paid_amount, due_rule, state, created_by)
        values (${newId()}, ${E}, ${orderId}, 1, 'advance', 'Advance', 9000, 9000, 'on_confirmation',
                'paid', ${lc.id})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                 segment, scheme, flow, owner_id, created_by)
        values (${projectId}, ${E}, ${`F3${f.tag}/PRJ/${String(n)}`}, '2098-99', ${orderId}, ${f.account},
                ${f.site}, 'farmer_pumps', 'none', 'standard', ${pm.id}, ${pm.id})`;
      for (const [i, key] of [
        'survey',
        'dispatch',
        'install',
        'commission',
        'handover',
      ].entries()) {
        await tx`insert into project_milestones (id, entity_id, project_id, position, key)
          values (${newId()}, ${E}, ${projectId}, ${i + 1}, ${key})`;
      }
      await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        values (${newId()}, ${E}, ${projectId}, ${eng.id}, ${pm.id})`;
    }),
  );
  return { orderId, projectId };
}

interface Job {
  orderId: string;
  projectId: string;
  dispatchId: string;
  serialNo: string;
}

/** A job whose one pump left the hub on a delivery (in transit), or stopped at `ready`. */
async function deliveryOf(until: 'ready' | 'in_transit' = 'in_transit'): Promise<Job> {
  const { itemId, serialNo } = await pumpInStock();
  const { orderId, projectId } = await orderAndProject(itemId);
  const made = await run(manager, createDispatch, {
    entityId: E,
    kind: 'delivery',
    salesOrderId: orderId,
    hubId: s.hub,
  });
  const [line] = await asMigrator(
    (m) =>
      m<{ id: string }[]>`select id from dispatch_lines where dispatch_id = ${made.dispatchId}`,
  );
  if (!line) throw new Error('no line');
  await run(manager, pickDispatch, {
    entityId: E,
    dispatchId: made.dispatchId,
    lineId: line.id,
    serialNos: [serialNo],
  });
  await run(manager, readyDispatch, { entityId: E, dispatchId: made.dispatchId });
  if (until === 'in_transit') {
    await run(manager, departDispatch, {
      entityId: E,
      dispatchId: made.dispatchId,
      driverName: 'Field suite driver',
    });
  }
  return { orderId, projectId, dispatchId: made.dispatchId, serialNo };
}

function arrive(who: Principal, job: Job, photo: string, key?: string, entityId = E) {
  return run(
    who,
    arriveDispatch,
    { entityId, projectId: job.projectId, dispatchId: job.dispatchId, arrivalPhotoFileId: photo },
    key,
  );
}

async function stateOf(table: 'dispatches' | 'sales_orders', id: string): Promise<string> {
  const [row] = await asMigrator(
    (m) => m<{ state: string }[]>`select state from ${m(table)} where id = ${id}`,
  );
  return row?.state ?? '';
}

async function serialRow(serialNo: string) {
  const [row] = await asMigrator(
    (m) => m<{ state: string; account_id: string | null; warranty_until: string | null }[]>`
      select state, account_id, warranty_until::text from serials where serial_no = ${serialNo}`,
  );
  return row;
}

function deliveredEvents(dispatchId: string) {
  return asOutboxPublisher(
    (m) => m<{ n: number }[]>`select count(*)::int as n from outbox_events
      where type = 'inventory.dispatch.delivered' and aggregate_id = ${dispatchId}`,
  );
}

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  manager = await person('inventory_manager');
  pm = await person('project_manager');
  lc = await createTestPrincipal('tele_caller_lc', [E]);
  eng = await person('field_engineer');
  eng2 = await person('field_engineer');
  stranger = await person('field_engineer');
  engOther = await person('field_engineer', [OTHER]);
  s = await stockFixture(exec.id);
  f = await reservationFixture(E, lc.id, PIN);
  // The other hub receives a transfer (the stock fixture gives it a storage bin only).
  await asMigrator(
    (m) => m`insert into bins (id, warehouse_id, code, kind, created_by) values
      (${newId()}, ${s.otherHub}, 'RECEIVING', 'receiving', ${exec.id}),
      (${newId()}, ${s.otherHub}, 'DISPATCH', 'dispatch', ${exec.id})`,
  );
});

// The run's own items leave the catalogue once it is done, so the field app's reference data does
// not grow with every run of this file.
afterAll(async () => {
  await asMigrator(
    (m) => m`update items set archived_at = now()
              where archived_at is null
                and (sku like ${`F3-${f.tag}-%`} or sku in (${`SC-${s.tag}`}, ${`SP-${s.tag}`},
                     ${`RP-${f.tag}`}, ${`RI-${f.tag}`}))`,
  );
});

describe('inventory.dispatch.arrive', () => {
  it('records the arrival of an assigned engineer’s delivery with their own photo: the order moves and the serial goes to the customer under warranty', async () => {
    const job = await deliveryOf();
    const photo = await file(eng, 'arrival_photo');
    const out = await arrive(eng, job, photo);
    expect(out).toMatchObject({
      dispatchId: job.dispatchId,
      state: 'delivered',
      orderState: 'dispatched',
    });
    expect(await stateOf('dispatches', job.dispatchId)).toBe('delivered');
    expect(await stateOf('sales_orders', job.orderId)).toBe('dispatched');
    const serial = await serialRow(job.serialNo);
    expect(serial).toMatchObject({ state: 'with_customer', account_id: f.account });
    expect(serial?.warranty_until).not.toBeNull();
    expect(await deliveredEvents(job.dispatchId)).toEqual([{ n: 1 }]);
    // The audit rows carry states, never a value.
    const rows = await asMigrator(
      (m) => m<{ after: Record<string, unknown> }[]>`
        select after_json as after from audit_logs
         where aggregate_id = ${job.dispatchId} and command = 'inventory.dispatch.arrive'`,
    );
    expect(rows.map((r) => r.after)).toEqual([{ dispatchState: 'delivered' }]);
    // The office delivered first, or the arrival was sent again with a new key: nothing moves.
    await expect(arrive(eng, job, photo)).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'dispatch_transition_not_allowed' },
    });
    expect(await deliveredEvents(job.dispatchId)).toEqual([{ n: 1 }]);
  });

  it('records it by a direct call of the definer too, and once when the same key is sent again', async () => {
    const job = await deliveryOf();
    const photo = await file(eng, 'arrival_photo');
    await direct(eng, sql`select app.dispatch_arrive(${job.dispatchId}::uuid, ${photo}::uuid)`);
    expect(await stateOf('dispatches', job.dispatchId)).toBe('delivered');
    expect(await stateOf('sales_orders', job.orderId)).toBe('dispatched');

    const again = await deliveryOf();
    const second = await file(eng, 'arrival_photo');
    const key = newId();
    const first = await arrive(eng, again, second, key);
    const replay = await arrive(eng, again, second, key);
    expect(replay).toEqual(first);
    expect(await deliveredEvents(again.dispatchId)).toEqual([{ n: 1 }]);
  });

  it('takes a photo whose checks are still running, by the command and the definer, and refuses one not uploaded or refused', async () => {
    for (const status of UNUSABLE) {
      const job = await deliveryOf();
      const photo = await file(eng, 'arrival_photo', E, status);
      await expect(arrive(eng, job, photo)).rejects.toMatchObject({
        details: { reason: 'arrival_photo_missing' },
      });
      await expect(
        direct(eng, sql`select app.dispatch_arrive(${job.dispatchId}::uuid, ${photo}::uuid)`),
      ).rejects.toMatchObject({ details: { reason: 'arrival_photo_missing' } });
      expect(await stateOf('dispatches', job.dispatchId)).toBe('in_transit');
    }
    const job = await deliveryOf();
    await arrive(eng, job, await file(eng, 'arrival_photo', E, 'scanning'));
    expect(await stateOf('dispatches', job.dispatchId)).toBe('delivered');
    const other = await deliveryOf();
    const scanning = await file(eng, 'arrival_photo', E, 'scanning');
    await direct(
      eng,
      sql`select app.dispatch_arrive(${other.dispatchId}::uuid, ${scanning}::uuid)`,
    );
    expect(await stateOf('dispatches', other.dispatchId)).toBe('delivered');
  });

  it('is refused to an engineer not on the project, in another company, and to every agent', async () => {
    const job = await deliveryOf();
    const photo = await file(stranger, 'arrival_photo');
    await expect(arrive(stranger, job, photo)).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'dispatch_missing' },
    });
    await expect(
      direct(stranger, sql`select app.dispatch_arrive(${job.dispatchId}::uuid, ${photo}::uuid)`),
    ).rejects.toMatchObject({ details: { reason: 'dispatch_missing' } });
    // The engineer of another company names this company, or their own.
    const otherPhoto = await file(engOther, 'arrival_photo', OTHER);
    await expect(arrive(engOther, job, otherPhoto)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(arrive(engOther, job, otherPhoto, undefined, OTHER)).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(
      direct(
        engOther,
        sql`select app.dispatch_arrive(${job.dispatchId}::uuid, ${otherPhoto}::uuid)`,
      ),
    ).rejects.toMatchObject({ details: { reason: 'dispatch_missing' } });
    // No agent holds the grant, and the definer refuses any request that is not a person's.
    const agentPhoto = await file(eng, 'arrival_photo');
    await expect(arrive(orchestrator(), job, agentPhoto)).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(
      direct(
        orchestrator(),
        sql`select app.dispatch_arrive(${job.dispatchId}::uuid, ${agentPhoto}::uuid)`,
      ),
    ).rejects.toThrow();
    // Accounts and a Lead Converter hold no grant.
    await expect(arrive(lc, job, photo)).rejects.toMatchObject({ code: 'forbidden' });
    expect(await stateOf('dispatches', job.dispatchId)).toBe('in_transit');
  });

  it('refuses a dispatch not in transit, someone else’s photo and a transfer', async () => {
    const ready = await deliveryOf('ready');
    const photo = await file(eng, 'arrival_photo');
    // The engineer sees a delivery only once it has left the hub.
    await expect(arrive(eng, ready, photo)).rejects.toMatchObject({
      details: { reason: 'dispatch_missing' },
    });
    await expect(
      direct(eng, sql`select app.dispatch_arrive(${ready.dispatchId}::uuid, ${photo}::uuid)`),
    ).rejects.toMatchObject({ details: { reason: 'dispatch_transition_not_allowed' } });

    const job = await deliveryOf();
    const managersPhoto = await file(manager, 'arrival_photo');
    await expect(arrive(eng, job, managersPhoto)).rejects.toMatchObject({
      code: 'validation_failed',
      details: { reason: 'arrival_photo_missing' },
    });
    await expect(
      direct(eng, sql`select app.dispatch_arrive(${job.dispatchId}::uuid, ${managersPhoto}::uuid)`),
    ).rejects.toMatchObject({ details: { reason: 'arrival_photo_missing' } });

    // A transfer between the hubs, in transit: an engineer has no job of it; the office's holder of
    // the grant is told it is no delivery.
    await asPrincipal(manager, ({ tx }) =>
      stockMove(tx, [
        {
          reason: 'adjust_gain',
          entityId: E,
          itemId: s.cable,
          toBinId: s.binB,
          qty: '5',
          unitCost: '10.00',
        },
      ]),
    );
    const transfer = await run(manager, createDispatch, {
      entityId: E,
      kind: 'transfer',
      hubId: s.hub,
      toHubId: s.otherHub,
      lines: [{ itemId: s.cable, qty: '1.000' }],
    });
    const [tline] = await asMigrator(
      (m) =>
        m<
          { id: string }[]
        >`select id from dispatch_lines where dispatch_id = ${transfer.dispatchId}`,
    );
    await run(manager, pickDispatch, {
      entityId: E,
      dispatchId: transfer.dispatchId,
      lineId: tline?.id,
      qty: '1.000',
    });
    await run(manager, readyDispatch, { entityId: E, dispatchId: transfer.dispatchId });
    await run(manager, departDispatch, { entityId: E, dispatchId: transfer.dispatchId });
    const managerPhoto = await file(manager, 'arrival_photo');
    await expect(
      run(manager, arriveDispatch, {
        entityId: E,
        projectId: job.projectId,
        dispatchId: transfer.dispatchId,
        arrivalPhotoFileId: managerPhoto,
      }),
    ).rejects.toMatchObject({ details: { reason: 'dispatch_arrive_delivery_only' } });
    await expect(
      direct(
        manager,
        sql`select app.dispatch_arrive(${transfer.dispatchId}::uuid, ${managerPhoto}::uuid)`,
      ),
    ).rejects.toMatchObject({ details: { reason: 'dispatch_arrive_delivery_only' } });
    await expect(
      direct(eng, sql`select app.dispatch_arrive(${transfer.dispatchId}::uuid, ${photo}::uuid)`),
    ).rejects.toMatchObject({ details: { reason: 'dispatch_missing' } });
    expect(await stateOf('dispatches', transfer.dispatchId)).toBe('in_transit');
  });

  it('leaves the office’s deliver as it was: the same order step, serial and event', async () => {
    const job = await deliveryOf();
    const photo = await file(manager, 'arrival_photo');
    const out = await run(manager, deliverDispatch, {
      entityId: E,
      dispatchId: job.dispatchId,
      arrivalPhotoFileId: photo,
    });
    expect(out).toMatchObject({ state: 'delivered', orderState: 'dispatched' });
    expect(await serialRow(job.serialNo)).toMatchObject({ state: 'with_customer' });
    expect(await deliveredEvents(job.dispatchId)).toEqual([{ n: 1 }]);
    // The engineer's arrival after it is no longer in transit.
    await expect(arrive(eng, job, await file(eng, 'arrival_photo'))).rejects.toMatchObject({
      code: 'conflict',
    });
    // An engineer still may not deliver as the office does.
    const other = await deliveryOf();
    await expect(
      run(eng, deliverDispatch, {
        entityId: E,
        dispatchId: other.dispatchId,
        arrivalPhotoFileId: await file(eng, 'arrival_photo'),
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('the engineer’s material (app.job_dispatches())', () => {
  it('reads their job’s deliveries, lines and serials with no value or cost, on both pools, and no other job’s', async () => {
    const job = await deliveryOf();
    const mine = await asPrincipal(eng, ({ tx }) => readJobDispatches(tx, [job.projectId]));
    expect(mine).toEqual([expect.objectContaining({ id: job.dispatchId, state: 'in_transit' })]);
    const [row] = await asPrincipal(
      eng,
      async ({ tx }) =>
        (await tx.execute(
          sql`select * from app.job_dispatches(${`{${job.projectId}}`}::uuid[])`,
        )) as unknown as Record<string, unknown>[],
    );
    expect(Object.keys(row ?? {}).sort()).toEqual(
      [
        'arrival_recorded',
        'challan_no',
        'delivered_at',
        'departed_at',
        'dispatch_id',
        'dispatch_no',
        'driver_name',
        'entity_id',
        'lines',
        'project_created_at',
        'project_id',
        'state',
        'updated_at',
        'vehicle_no',
      ].sort(),
    );
    expect(row?.lines).toEqual([
      expect.objectContaining({ qty: '1.000', serialNos: [job.serialNo] }),
    ]);
    // The names of the fields, not what they hold: a made-up serial can spell any word.
    const [line] = (row?.lines ?? []) as Record<string, unknown>[];
    expect(Object.keys(line ?? {}).sort()).toEqual([
      'itemId',
      'name',
      'qty',
      'serialNos',
      'sku',
      'unit',
    ]);
    const reader = await withRequestContext(
      eng,
      {},
      ({ tx }) => readJobDispatches(tx, [job.projectId]),
      { reader: true },
    );
    expect(reader).toEqual(mine);
    // D2's policies are unchanged: the engineer reads no dispatch row of their own.
    const rows = await asPrincipal(
      eng,
      async ({ tx }) =>
        (await tx.execute(
          sql`select id from dispatches where id = ${job.dispatchId}`,
        )) as unknown[],
    );
    expect(rows).toEqual([]);
    // Another engineer's job, and a person without the stock or arrival grant.
    expect(await asPrincipal(stranger, ({ tx }) => readJobDispatches(tx, [job.projectId]))).toEqual(
      [],
    );
    await expect(
      asPrincipal(lc, ({ tx }) => readJobDispatches(tx, [job.projectId])),
    ).rejects.toThrow();
  });
});

describe('a confirmed visit puts its engineer on the project', () => {
  it('adds the engineer on confirm and the new one on a move, and keeps everyone else', async () => {
    const { itemId } = await pumpInStock();
    const { projectId } = await orderAndProject(itemId);
    const [step] = await asMigrator(
      (m) => m<{ id: string }[]>`select id from project_milestones
        where project_id = ${projectId} and key = 'survey'`,
    );
    const day = `2096-0${String(1 + (seq % 9))}-1${String(seq % 9)}`;
    const proposed = await run<ScheduleSlotDto>(pm, proposeSlot, {
      entityId: E,
      projectId,
      milestoneId: step?.id,
      engineerId: eng2.id,
      startsAt: new Date(`${day}T10:00:00+05:30`).toISOString(),
      endsAt: new Date(`${day}T12:00:00+05:30`).toISOString(),
    });
    const people = async () =>
      (
        await asMigrator(
          (m) => m<{ person_id: string }[]>`select person_id from project_assignments
            where project_id = ${projectId} order by person_id`,
        )
      ).map((r) => r.person_id);
    // A proposal is no booking: nobody is added.
    expect(await people()).toEqual([eng.id]);
    await run<ScheduleSlotDto>(pm, confirmSlot, { entityId: E, slotId: proposed.id });
    expect(await people()).toEqual([eng.id, eng2.id].sort());
    await run<ScheduleSlotDto>(pm, moveSlot, {
      entityId: E,
      slotId: proposed.id,
      engineerId: stranger.id,
      startsAt: new Date(`${day}T13:00:00+05:30`).toISOString(),
      endsAt: new Date(`${day}T15:00:00+05:30`).toISOString(),
    });
    expect(await people()).toEqual([eng.id, eng2.id, stranger.id].sort());
    // The project's audit rows record its whole set of people before and after, as J1's assign.
    const audit = await asMigrator(
      (m) => m<{ command: string; before: unknown; after: unknown }[]>`
        select command, before_json as before, after_json as after from audit_logs
         where aggregate_id = ${projectId} and command like 'projects.slot.%'
         order by created_at`,
    );
    expect(audit).toEqual([
      {
        command: 'projects.slot.confirm',
        before: { assigneeIds: [eng.id] },
        after: { assigneeIds: [eng.id, eng2.id].sort() },
      },
      {
        command: 'projects.slot.move',
        before: { assigneeIds: [eng.id, eng2.id].sort() },
        after: { assigneeIds: [eng.id, eng2.id, stranger.id].sort() },
      },
    ]);
    // The definer is a scheduler's alone.
    await expect(
      asPrincipal(eng, ({ tx }) =>
        tx.execute(sql`select app.slot_assign_people(${proposed.id}::uuid)`),
      ),
    ).rejects.toThrow();
  });
});

describe('the site survey', () => {
  const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();

  async function projectOnly(): Promise<string> {
    const { itemId } = await pumpInStock();
    const { projectId } = await orderAndProject(itemId);
    await asMigrator(
      (m) => m`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        values (${newId()}, ${E}, ${projectId}, ${eng2.id}, ${pm.id})`,
    );
    return projectId;
  }

  function save(
    who: Principal,
    projectId: string,
    answers: Record<string, unknown>,
    editedAt: Record<string, string>,
    surveyId = newId(),
    entityId = E,
  ) {
    return run<SurveyDto>(who, saveSurvey, { entityId, projectId, surveyId, answers, editedAt });
  }

  /** What the project's survey still waits for, as the engineer's step is told. */
  async function missingAtSurvey(projectId: string): Promise<string[]> {
    const rows = (await asPrincipal(eng, ({ tx }) =>
      tx.execute(sql`select k from app.project_missing_documents(${projectId}::uuid, 'survey') k`),
    )) as unknown as { k: string }[];
    return rows.map((r) => r.k);
  }

  /** A project whose survey holds one photo tagged for the site photos, with that photo's file. */
  async function withSitePhoto(): Promise<{ projectId: string; before: string[]; fileId: string }> {
    const projectId = await projectOnly();
    const surveyId = newId();
    await save(eng, projectId, { drive: 'solar' }, { drive: at(1) }, surveyId);
    const before = await missingAtSurvey(projectId);
    const fileId = await file(eng, 'survey_photo');
    await run(eng, addSurveyPhoto, {
      entityId: E,
      projectId,
      surveyId,
      photoId: newId(),
      fileId,
      requirementCode: 'site_photos',
    });
    return { projectId, before, fileId };
  }

  it('merges two phones field by field and keeps an office edit made later', async () => {
    const projectId = await projectOnly();
    const surveyId = newId();
    // Phone A starts it offline; phone B, offline too, under its own id: one survey per job.
    const a = await save(
      eng,
      projectId,
      { pumpType: 'submersible' },
      { pumpType: at(60) },
      surveyId,
    );
    expect(a).toMatchObject({ id: surveyId, kind: 'pump', state: 'open', newerOnServer: [] });
    const b = await save(eng2, projectId, { drawdownM: 12 }, { drawdownM: at(50) });
    expect(b).toMatchObject({ id: surveyId, answers: { pumpType: 'submersible', drawdownM: 12 } });
    // The office sets the static level now; phone A's earlier edit of it arrives afterwards.
    await save(pm, projectId, { staticLevelM: 40 }, { staticLevelM: at(0) });
    const late = await save(
      eng,
      projectId,
      { staticLevelM: 35, deliveryHeightM: 3 },
      { staticLevelM: at(30), deliveryHeightM: at(30) },
    );
    expect(late.newerOnServer).toEqual(['staticLevelM']);
    expect(late.answers).toEqual({
      pumpType: 'submersible',
      drawdownM: 12,
      staticLevelM: 40,
      deliveryHeightM: 3,
    });
    // An edit naming nothing it carries is refused, never answered as made.
    await expect(save(eng, projectId, { flowLph: 100 }, {})).rejects.toMatchObject({
      details: { reason: 'survey_edit_no_fields' },
    });
    // A rooftop's answer on a pump job.
    await expect(
      save(eng, projectId, { roofAreaSqm: 10 }, { roofAreaSqm: at(1) }),
    ).rejects.toMatchObject({ details: { reason: 'survey_kind_mismatch' } });
    // The audit rows name the fields, never an answer.
    const rows = await asMigrator(
      (m) => m<{ after: Record<string, unknown> }[]>`select after_json as after from audit_logs
        where aggregate_id = ${surveyId} and command = 'projects.survey.save' order by created_at`,
    );
    expect(withoutIds(rows)).not.toMatch(/submersible|40|35/);
  });

  it('takes an answer the person emptied, and merges it by its time as any other', async () => {
    const projectId = await projectOnly();
    const surveyId = newId();
    const stored = async () => {
      const [row] = await asMigrator(
        (m) => m<{ answers: Record<string, unknown>; stamped: string[] }[]>`
          select answers_json as answers,
                 array(select jsonb_object_keys(field_changed_at) order by 1) as stamped
            from surveys where id = ${surveyId}`,
      );
      return row;
    };
    // A field emptied before it was ever sent starts the survey without it.
    const first = await save(
      eng,
      projectId,
      { remarks: null, drive: 'solar' },
      { remarks: at(90), drive: at(90) },
      surveyId,
    );
    expect(first.answers).toEqual({ drive: 'solar' });
    await save(eng, projectId, { remarks: 'Gate' }, { remarks: at(80) });

    // Emptied on one phone: gone from the answers, its time kept.
    const emptied = await save(eng2, projectId, { remarks: null }, { remarks: at(0) });
    expect(emptied).toMatchObject({ answers: { drive: 'solar' }, newerOnServer: [] });
    expect(await stored()).toEqual({ answers: { drive: 'solar' }, stamped: ['drive', 'remarks'] });
    // Emptied again, it changes nothing more.
    const again = await save(eng, projectId, { remarks: null }, { remarks: at(0) });
    expect(again).toMatchObject({ answers: { drive: 'solar' }, newerOnServer: [] });

    // Words another phone wrote before that come late: they do not bring the remarks back unseen.
    const late = await save(eng, projectId, { remarks: 'Old' }, { remarks: at(30) });
    expect(late).toMatchObject({ answers: { drive: 'solar' }, newerOnServer: ['remarks'] });
    // The other order: the office wrote after the phone emptied, and its words stay.
    await save(pm, projectId, { remarks: 'Ask at the shop' }, { remarks: at(0) });
    const older = await save(eng, projectId, { remarks: null }, { remarks: at(20) });
    expect(older.newerOnServer).toEqual(['remarks']);
    expect(older.answers).toEqual({ drive: 'solar', remarks: 'Ask at the shop' });

    // An older app sends no null, and what it leaves out stays as it is.
    const oldApp = await save(eng, projectId, { drawdownM: 4 }, { drawdownM: at(0) });
    expect(oldApp.answers).toEqual({ drive: 'solar', remarks: 'Ask at the shop', drawdownM: 4 });
    // A number is emptied as the remarks are, and its survey cannot be submitted without it.
    const number = await save(eng, projectId, { drawdownM: null }, { drawdownM: at(0) });
    expect(number.answers).toEqual({ drive: 'solar', remarks: 'Ask at the shop' });
    await expect(
      run(eng, submitSurvey, { entityId: E, projectId, surveyId }),
    ).rejects.toMatchObject({ details: { reason: 'survey_incomplete' } });
    // Another kind's field is refused emptied as well.
    await expect(
      save(eng, projectId, { roofAreaSqm: null }, { roofAreaSqm: at(0) }),
    ).rejects.toMatchObject({ details: { reason: 'survey_kind_mismatch' } });
    // The trail names the field, never what it said.
    const trail = await asMigrator(
      (m) => m<{ after: string }[]>`select after_json::text as after from audit_logs
        where aggregate_id = ${surveyId} and command = 'projects.survey.save'`,
    );
    expect(trail.some((r) => r.after.includes('remarks'))).toBe(true);
    expect(trail.some((r) => r.after.includes('Gate'))).toBe(false);
  });

  it('names the missing fields, then submits once; a save after it is a change of state', async () => {
    const projectId = await projectOnly();
    const surveyId = newId();
    await save(
      eng,
      projectId,
      { pumpType: 'submersible', drive: 'grid' },
      { pumpType: at(5), drive: at(5) },
      surveyId,
    );
    const submit = () => run<SurveyDto>(eng, submitSurvey, { entityId: E, projectId, surveyId });
    await expect(submit()).rejects.toMatchObject({
      code: 'validation_failed',
      details: {
        reason: 'survey_incomplete',
        missing: [
          'pipeMaterial',
          'staticLevelM',
          'drawdownM',
          'deliveryHeightM',
          'pipeLengthM',
          'pipeInnerDiameterMm',
          'flowLph',
        ],
      },
    });
    await save(
      eng,
      projectId,
      {
        pipeMaterial: 'hdpe',
        staticLevelM: 30,
        drawdownM: 5,
        deliveryHeightM: 2,
        pipeLengthM: 40,
        pipeInnerDiameterMm: 50,
        flowLph: 5000,
        remarks: 'well kept site',
      },
      Object.fromEntries(
        [
          'pipeMaterial',
          'staticLevelM',
          'drawdownM',
          'deliveryHeightM',
          'pipeLengthM',
          'pipeInnerDiameterMm',
          'flowLph',
          'remarks',
        ].map((k) => [k, at(4)]),
      ),
    );
    const done = await submit();
    expect(done).toMatchObject({ state: 'submitted', submittedBy: eng.id });
    await expect(save(eng, projectId, { flowLph: 10 }, { flowLph: at(1) })).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'survey_transition_not_allowed' },
    });
    await expect(submit()).rejects.toMatchObject({ code: 'conflict' });
    // A photo of a submitted survey is a change of state too.
    await expect(
      run(eng, addSurveyPhoto, {
        entityId: E,
        projectId,
        surveyId,
        photoId: newId(),
        fileId: await file(eng, 'survey_photo'),
      }),
    ).rejects.toMatchObject({ code: 'conflict' });
  });

  it('meets J3’s site photos with a tagged photo, refuses another tag and someone else’s photo', async () => {
    const projectId = await projectOnly();
    const surveyId = newId();
    await save(eng, projectId, { drive: 'solar' }, { drive: at(1) }, surveyId);
    const missing = () => missingAtSurvey(projectId);
    expect(await missing()).toContain('site_photos');
    const add = (fileId: string, requirementCode?: string, photoId = newId()) =>
      run<{ id: string }>(eng, addSurveyPhoto, {
        entityId: E,
        projectId,
        surveyId,
        photoId,
        fileId,
        ...(requirementCode === undefined ? {} : { requirementCode }),
      });
    // An untagged photo meets nothing.
    await add(await file(eng, 'survey_photo'));
    expect(await missing()).toContain('site_photos');
    await expect(add(await file(eng, 'survey_photo'), 'electricity_bill')).rejects.toMatchObject({
      details: { reason: 'survey_photo_requirement' },
    });
    await expect(add(await file(eng2, 'survey_photo'), 'site_photos')).rejects.toMatchObject({
      details: { reason: 'survey_photo_file' },
    });
    const tagged = await add(await file(eng, 'survey_photo'), 'site_photos');
    expect(await missing()).not.toContain('site_photos');
    await run(eng, removeSurveyPhoto, { entityId: E, projectId, surveyId, photoId: tagged.id });
    expect(await missing()).toContain('site_photos');
    const kept = await asMigrator(
      (m) => m<{ removed: boolean }[]>`select removed_at is not null as removed from survey_photos
        where id = ${tagged.id}`,
    );
    expect(kept).toEqual([{ removed: true }]);
  });

  it('takes a photo whose checks are still running, refuses one not uploaded or refused, and stops counting a site photo its checks refused later', async () => {
    const projectId = await projectOnly();
    const surveyId = newId();
    await save(eng, projectId, { drive: 'solar' }, { drive: at(1) }, surveyId);
    const missing = () => missingAtSurvey(projectId);
    const add = (fileId: string) =>
      run<{ id: string }>(eng, addSurveyPhoto, {
        entityId: E,
        projectId,
        surveyId,
        photoId: newId(),
        fileId,
        requirementCode: 'site_photos',
      });
    // The insert policy holds the same rule for a statement of the person's own.
    const insert = (fileId: string) =>
      asPrincipal(eng, ({ tx }) =>
        tx.execute(sql`insert into survey_photos (id, entity_id, survey_id, project_id, file_id,
                         added_by, added_at)
                       values (${newId()}, ${E}, ${surveyId}, ${projectId}, ${fileId}, ${eng.id},
                               now())`),
      );
    for (const status of UNUSABLE) {
      await expect(add(await file(eng, 'survey_photo', E, status))).rejects.toMatchObject({
        details: { reason: 'survey_photo_file' },
      });
      await expect(insert(await file(eng, 'survey_photo', E, status))).rejects.toThrow();
    }
    await insert(await file(eng, 'survey_photo', E, 'scanning'));
    expect(await missing()).toContain('site_photos');
    const scanning = await file(eng, 'survey_photo', E, 'scanning');
    await add(scanning);
    expect(await missing()).not.toContain('site_photos');
    // Its checks refuse it afterwards: it no longer meets the requirement.
    await asMigrator((m) => m`update files set status = 'rejected' where id = ${scanning}`);
    expect(await missing()).toContain('site_photos');
  });

  it('meets the site photos alone with a tagged photo: the other papers stay missing', async () => {
    const { projectId, before } = await withSitePhoto();
    expect(before).toEqual(['electricity_bill', 'identity_proof', 'site_photos']);
    expect(await missingAtSurvey(projectId)).toEqual(['electricity_bill', 'identity_proof']);
  });

  it('stops counting a site photo whose file was deleted', async () => {
    const { projectId, before, fileId } = await withSitePhoto();
    expect(await missingAtSurvey(projectId)).not.toContain('site_photos');
    await asMigrator((m) => m`update files set deleted_at = now() where id = ${fileId}`);
    expect(await missingAtSurvey(projectId)).toEqual(before);
  });

  it('is refused to a person not on the project, in another company, and to every agent', async () => {
    const projectId = await projectOnly();
    const surveyId = newId();
    await expect(
      save(stranger, projectId, { drive: 'grid' }, { drive: at(1) }),
    ).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(save(lc, projectId, { drive: 'grid' }, { drive: at(1) })).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(
      save(engOther, projectId, { drive: 'grid' }, { drive: at(1) }),
    ).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(
      save(engOther, projectId, { drive: 'grid' }, { drive: at(1) }, newId(), OTHER),
    ).rejects.toMatchObject({ code: 'not_found' });
    await expect(
      save(orchestrator(), projectId, { drive: 'grid' }, { drive: at(1) }),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await save(eng, projectId, { drive: 'grid' }, { drive: at(1) }, surveyId);
    for (const [command, input] of [
      [submitSurvey, { entityId: E, projectId, surveyId }],
      [addSurveyPhoto, { entityId: E, projectId, surveyId, photoId: newId(), fileId: newId() }],
      [removeSurveyPhoto, { entityId: E, projectId, surveyId, photoId: newId() }],
    ] as const) {
      await expect(run(lc, command, input)).rejects.toMatchObject({ code: 'forbidden' });
      await expect(run(stranger, command, input)).rejects.toMatchObject({ code: 'not_found' });
      await expect(run(engOther, command, input)).rejects.toMatchObject({ code: 'forbidden' });
      await expect(run(orchestrator(), command, input)).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    // The database holds the same line for a write through the policies: the Orchestrator holds
    // projects.write, and the survey's guard still refuses it.
    await expect(
      asPrincipal(orchestrator(), ({ tx }) =>
        tx.execute(sql`update surveys set answers_json = '{}'::jsonb where id = ${surveyId}`),
      ),
    ).rejects.toThrow();
    const [after] = await asMigrator(
      (m) => m<{ answers: Record<string, unknown> }[]>`select answers_json as answers from surveys
        where id = ${surveyId}`,
    );
    expect(after?.answers).toEqual({ drive: 'grid' });
  });
});

describe('projects.handover.sign', () => {
  it('records the customer’s signature on the handover step, append-only, with the person’s own PNG', async () => {
    const { itemId } = await pumpInStock();
    const { projectId } = await orderAndProject(itemId);
    const sign = (who: Principal, fileId: string, entityId = E) =>
      run<{ id: string; milestoneId: string; signerName: string }>(who, signHandover, {
        entityId,
        projectId,
        signatureId: newId(),
        fileId,
        signerName: 'Customer at the site',
      });
    const first = await sign(eng, await file(eng, 'signature'));
    const second = await sign(eng, await file(eng, 'signature'));
    expect(first.milestoneId).toBe(second.milestoneId);
    const kept = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from project_signatures
        where project_id = ${projectId}`,
    );
    expect(kept).toEqual([{ n: 2 }]);
    await expect(sign(eng, await file(eng2, 'signature'))).rejects.toMatchObject({
      details: { reason: 'signature_file' },
    });
    await expect(sign(eng, await file(eng, 'survey_photo'))).rejects.toMatchObject({
      details: { reason: 'signature_file' },
    });
    // Denied: a person not on the project, a role without the grant, another company, an agent.
    const someone = await file(stranger, 'signature');
    await expect(sign(stranger, someone)).rejects.toMatchObject({ code: 'not_found' });
    await expect(sign(lc, someone)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(sign(engOther, someone)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(sign(engOther, someone, OTHER)).rejects.toMatchObject({ code: 'not_found' });
    await expect(sign(orchestrator(), someone)).rejects.toMatchObject({ code: 'forbidden' });
    // Append-only, whoever writes.
    await expect(
      asMigrator((m) => m`update project_signatures set signer_name = 'x' where id = ${first.id}`),
    ).rejects.toThrow();
    // The audit row names the step, never the signer.
    const rows = await asMigrator(
      (m) => m<{ after: Record<string, unknown> }[]>`select after_json as after from audit_logs
        where aggregate_id = ${first.id}`,
    );
    expect(rows.map((r) => r.after)).toEqual([{ milestoneKey: 'handover' }]);
  });

  it('is once by the phone’s id: sent again it answers what is recorded, and another’s id is taken', async () => {
    const { itemId } = await pumpInStock();
    const { projectId } = await orderAndProject(itemId);
    const sign = async (who: Principal, signatureId: string, project = projectId) =>
      run<{ id: string; signerName: string; fileId: string }>(who, signHandover, {
        entityId: E,
        projectId: project,
        signatureId,
        fileId: await file(who, 'signature'),
        signerName: 'Customer at the site',
      });
    const id = newId();
    const first = await sign(eng, id);
    // Under a new key and with a new file, as a phone that kept it twice sends it.
    expect(await sign(eng, id)).toEqual(first);
    const rows = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from project_signatures
        where project_id = ${projectId}`,
    );
    expect(rows).toEqual([{ n: 1 }]);
    const trail = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from audit_logs
        where aggregate_id = ${id}`,
    );
    expect(trail).toEqual([{ n: 1 }]);
    // Never "not now", which the phone would send again for good: it is refused, with its reason.
    const taken = { code: 'conflict', details: { reason: 'record_id_taken' } };
    await asMigrator(
      (m) => m`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        values (${newId()}, ${E}, ${projectId}, ${eng2.id}, ${eng.id})`,
    );
    await expect(sign(eng2, id)).rejects.toMatchObject(taken);
    const other = await orderAndProject((await pumpInStock()).itemId);
    await expect(sign(eng, id, other.projectId)).rejects.toMatchObject(taken);
  });

  it('takes a signature whose checks are still running, and refuses one not uploaded or refused', async () => {
    const { itemId } = await pumpInStock();
    const { projectId } = await orderAndProject(itemId);
    const sign = (fileId: string) =>
      run<{ id: string }>(eng, signHandover, {
        entityId: E,
        projectId,
        signatureId: newId(),
        fileId,
        signerName: 'Customer at the site',
      });
    for (const status of UNUSABLE) {
      await expect(sign(await file(eng, 'signature', E, status))).rejects.toMatchObject({
        details: { reason: 'signature_file' },
      });
    }
    const [step] = await asMigrator(
      (m) => m<{ id: string }[]>`select id from project_milestones
        where project_id = ${projectId} and key = 'handover'`,
    );
    const refused = await file(eng, 'signature', E, 'rejected');
    await expect(
      asPrincipal(eng, ({ tx }) =>
        tx.execute(sql`insert into project_signatures (id, entity_id, project_id, milestone_id, file_id,
                         signer_name, recorded_by)
                       values (${newId()}, ${E}, ${projectId}, ${step?.id ?? ''}, ${refused},
                               'Customer at the site', ${eng.id})`),
      ),
    ).rejects.toThrow();
    const signed = await sign(await file(eng, 'signature', E, 'scanning'));
    expect(signed.id).toBeTruthy();
  });
});

describe('a field photo’s place and time (FLD-01)', () => {
  it('is kept on the file when the upload begins, with no position said as none, and refused for any other purpose', async () => {
    const begin = (purpose: string, capture: unknown, contentType = 'image/jpeg') =>
      run<{ fileId: string }>(eng, beginUpload, {
        entityId: E,
        purpose,
        name: 'site.jpg',
        contentType,
        size: 1000,
        sha256: 'd'.repeat(64),
        bucket: 'test-bucket',
        capture,
      });
    const placed = await begin('survey_photo', {
      at: '2026-11-30T05:30:00.000Z',
      lat: 26.912345,
      lng: 75.787654,
      accuracyM: 8.6,
    });
    const unplaced = await begin('arrival_photo', {
      at: '2026-11-30T05:31:00.000Z',
      lat: null,
      lng: null,
      accuracyM: null,
    });
    const rows = await asMigrator(
      (m) => m<
        {
          id: string;
          at: string | null;
          lat: string | null;
          lng: string | null;
          acc: number | null;
        }[]
      >`
        select id, captured_at::text as at, captured_lat::text as lat, captured_lng::text as lng,
               captured_accuracy_m as acc
          from files where id in (${placed.fileId}, ${unplaced.fileId})`,
    );
    expect(rows.find((r) => r.id === placed.fileId)).toMatchObject({
      lat: '26.912345',
      lng: '75.787654',
      acc: 9,
    });
    expect(rows.find((r) => r.id === unplaced.fileId)).toMatchObject({
      lat: null,
      lng: null,
      acc: null,
    });
    expect(rows.every((r) => r.at !== null)).toBe(true);
    await expect(
      run(pm, beginUpload, {
        entityId: E,
        purpose: 'expense_receipt',
        name: 'bill.jpg',
        contentType: 'image/jpeg',
        size: 1000,
        sha256: 'd'.repeat(64),
        bucket: 'test-bucket',
        capture: { at: '2026-11-30T05:30:00.000Z', lat: null, lng: null, accuracyM: null },
      }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
    // The database holds the same line, and refuses a position half given.
    const receipt = newId();
    await expect(
      asMigrator(
        (m) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                    sha256, status, captured_at, created_by)
          values (${receipt}, ${E}, 'expense_receipt', 'test', ${`test/${receipt}`}, 'bill.jpg',
                  'image/jpeg', 1, ${'e'.repeat(64)}, 'ready', now(), ${pm.id})`,
      ),
    ).rejects.toMatchObject({ constraint_name: 'files_captured_check' });
    const half = newId();
    await expect(
      asMigrator(
        (m) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                    sha256, status, captured_at, captured_lat, created_by)
          values (${half}, ${E}, 'survey_photo', 'test', ${`test/${half}`}, 'site.jpg', 'image/jpeg',
                  1, ${'e'.repeat(64)}, 'ready', now(), 26.9, ${eng.id})`,
      ),
    ).rejects.toMatchObject({ constraint_name: 'files_captured_check' });
  });
});

describe('the web’s reads of the field records', () => {
  it('show the survey, its photos with their place and time, the signature and the app’s arrival, to those who read them', async () => {
    const job = await deliveryOf();
    const ref = { entityId: E, projectId: job.projectId };
    // Nothing yet.
    expect(await asPrincipal(pm, (ctx) => readProjectSurvey(ctx, ref))).toEqual({
      survey: null,
      photos: [],
      engineerName: null,
      submittedByName: null,
    });
    expect(await asPrincipal(pm, (ctx) => readHandoverSignature(ctx, ref))).toEqual({
      signature: null,
      count: 0,
    });
    const surveyId = newId();
    await run(eng, saveSurvey, {
      ...ref,
      surveyId,
      answers: { drive: 'solar', remarks: 'Borewell beside the gate' },
      editedAt: { drive: new Date().toISOString(), remarks: new Date().toISOString() },
    });
    const placed = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                  status, captured_at, captured_lat, captured_lng, captured_accuracy_m,
                                  created_by)
        values (${placed}, ${E}, 'survey_photo', 'test', ${`test/${placed}`}, 'site.jpg', 'image/jpeg', 1,
                ${'c'.repeat(64)}, 'ready', '2026-11-30T05:30:00Z', 26.9, 75.8, 7, ${eng.id})`,
    );
    await run(eng, addSurveyPhoto, {
      ...ref,
      surveyId,
      photoId: newId(),
      fileId: placed,
      requirementCode: 'site_photos',
    });
    const office = await asPrincipal(pm, (ctx) => readProjectSurvey(ctx, ref));
    expect(office.survey).toMatchObject({ id: surveyId, state: 'open' });
    expect(office.photos).toEqual([
      expect.objectContaining({
        fileId: placed,
        requirementCode: 'site_photos',
        canOpen: true,
        capture: { capturedAt: '2026-11-30T05:30:00.000Z', lat: 26.9, lng: 75.8, accuracyM: 7 },
      }),
    ]);
    // Another engineer on the job reads the survey, but not the photo's file.
    await asMigrator(
      (m) => m`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        values (${newId()}, ${E}, ${job.projectId}, ${eng2.id}, ${pm.id})`,
    );
    const colleague = await asPrincipal(eng2, (ctx) => readProjectSurvey(ctx, ref));
    expect(colleague.photos).toEqual([expect.objectContaining({ canOpen: false, capture: null })]);
    await expect(asPrincipal(stranger, (ctx) => readProjectSurvey(ctx, ref))).rejects.toMatchObject(
      { code: 'not_found' },
    );
    expect(
      await asPrincipal(pm, (ctx) => readPhotoCaptures(ctx, { entityId: E, fileIds: [placed] })),
    ).toEqual({
      captures: [
        {
          fileId: placed,
          capture: { capturedAt: '2026-11-30T05:30:00.000Z', lat: 26.9, lng: 75.8, accuracyM: 7 },
        },
      ],
    });

    await run(eng, signHandover, {
      ...ref,
      signatureId: newId(),
      fileId: await file(eng, 'signature'),
      signerName: 'Customer at the site',
    });
    const signed = await asPrincipal(pm, (ctx) => readHandoverSignature(ctx, ref));
    expect(signed).toMatchObject({
      count: 1,
      signature: { signerName: 'Customer at the site', canOpen: true },
    });

    // The arrival, recorded in the app with a photo carrying its place and time.
    const photo = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                  status, captured_at, created_by)
        values (${photo}, ${E}, 'arrival_photo', 'test', ${`test/${photo}`}, 'site.jpg', 'image/jpeg', 1,
                ${'c'.repeat(64)}, 'ready', now(), ${eng.id})`,
    );
    await arrive(eng, job, photo);
    const record = await asPrincipal(manager, (ctx) =>
      readArrivalRecord(ctx, { entityId: E, dispatchId: job.dispatchId }),
    );
    expect(record).toMatchObject({
      recordedInApp: true,
      recordedByName: 'field jobs suite field_engineer',
      capture: { lat: null, lng: null },
    });
    // The office's own arrival, with a photo from the website: not recorded in the app.
    const office2 = await deliveryOf();
    await run(manager, deliverDispatch, {
      entityId: E,
      dispatchId: office2.dispatchId,
      arrivalPhotoFileId: await file(manager, 'arrival_photo'),
    });
    expect(
      await asPrincipal(manager, (ctx) =>
        readArrivalRecord(ctx, { entityId: E, dispatchId: office2.dispatchId }),
      ),
    ).toEqual({ recordedInApp: false, recordedByName: null, capture: null });
  });
});
