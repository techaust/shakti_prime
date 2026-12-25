import { newId } from '@shakti/contracts';
import { asMigrator, STAGE_SEED, tierId } from '@shakti/db/testing';

/*
 * Orders with what was delivered on them and their projects, as whoever sold them asks after them
 * (docs/runs/phase7/fu-seller-sees.md). Every text a seller may never be told carries `HIDDEN`, so
 * a test searches a whole answer for it.
 */
export const HIDDEN = 'NEVERTOLD';

export interface SoldOrder {
  orderId: string;
  soNo: string;
  accountId: string;
  siteId: string;
  leadId: string | null;
  itemId: string;
  itemName: string;
  dispatchId: string;
  dispatchLineId: string;
  projectId: string;
}

const made: SoldOrder[] = [];
let serial = 0;

export interface SoldSpec {
  entityId: number;
  tag: string;
  /** Whose lead the order came from; for a dealer's own order, whose dealer it is. */
  owner: string | null;
  team?: string | null;
  dealer?: boolean;
  /** An order of the same customer as another one. */
  accountId?: string;
  manager?: string | null;
  project?: 'active' | 'on_hold' | 'completed' | 'cancelled' | 'none';
  dispatch?: 'delivered' | 'in_transit' | 'none';
  createdBy: string;
}

/** An order with one pump delivered and a pump project at its second step of three. */
export async function soldOrder(spec: SoldSpec): Promise<SoldOrder> {
  serial += 1;
  const { entityId, tag, createdBy } = spec;
  const lead = spec.dealer === true ? null : newId();
  const o: SoldOrder = {
    orderId: newId(),
    soNo: `SLD/SO/${tag}-${String(serial)}`,
    accountId: spec.accountId ?? newId(),
    siteId: newId(),
    leadId: lead,
    itemId: newId(),
    itemName: `Sold pump ${tag} ${String(serial)}`,
    dispatchId: newId(),
    dispatchLineId: newId(),
    projectId: newId(),
  };
  const team = spec.team ?? null;
  const stage = STAGE_SEED[0];
  if (stage === undefined) throw new Error('no pipeline stage is seeded');
  const project = spec.project ?? 'active';
  const dispatch = spec.dispatch ?? 'delivered';
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      if (spec.accountId === undefined) {
        await tx`insert into accounts (id, type, name, created_by)
          values (${o.accountId}, ${spec.dealer === true ? 'dealer' : 'farm'},
                  ${`${HIDDEN} customer ${tag} ${String(serial)}`}, ${createdBy})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
          values (${newId()}, ${o.accountId}, ${entityId}, ${spec.owner}, ${team}, ${createdBy})`;
      }
      await tx`insert into customer_sites (id, account_id, type, village, created_by)
        values (${o.siteId}, ${o.accountId}, 'borewell', ${`${HIDDEN} village`}, ${createdBy})`;
      if (lead !== null) {
        await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id, owner_id,
                   team_id, created_by)
          values (${lead}, ${entityId}, ${o.accountId}, ${o.siteId}, ${stage.pipelineId}, ${stage.id},
                  ${spec.owner}, ${team}, ${createdBy})`;
      }
      await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, is_active)
        values (${o.itemId}, ${`${HIDDEN}-${tag}-${String(serial)}`}, ${o.itemName}, 'pump', '8413', 'nos', true, true)`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, site_id,
                 account_type, tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                 tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${o.orderId}, ${entityId}, ${o.soNo}, '2097-98', ${lead === null ? null : newId()}, ${lead},
                ${o.accountId}, ${o.siteId}, ${spec.dealer === true ? 'dealer' : 'farm'}, ${tierId('dealer')},
                '08', 'intra', 'dispatched', 987654, 0, 0, 0, 0, 0, 987654, now(), ${createdBy}, ${createdBy})`;
      if (dispatch !== 'none') {
        const delivered = dispatch === 'delivered';
        await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id,
                   state, consignment_value, departed_at, delivered_at, arrival_photo_file_id, vehicle_no,
                   driver_name, created_by)
          values (${o.dispatchId}, ${entityId}, ${880_000 + serial}, 'delivery', ${o.orderId}, ${newId()},
                  ${dispatch}, 456789, now() - interval '3 days', ${delivered ? new Date('2026-12-20T08:00:00Z') : null},
                  ${delivered ? newId() : null}, 'RJ14HD0001', ${`${HIDDEN} driver`}, ${createdBy})`;
        await tx`insert into dispatch_lines (id, entity_id, dispatch_id, position, item_id, qty, qty_picked, value, created_by)
          values (${o.dispatchLineId}, ${entityId}, ${o.dispatchId}, 1, ${o.itemId}, 2, 2, 456789, ${createdBy})`;
      }
      if (project === 'none') return;
      const ended = project === 'cancelled';
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id, segment,
                 scheme, flow, state, hold_reason, cancel_reason, owner_id, created_by, created_at, state_changed_at)
        values (${o.projectId}, ${entityId}, ${`${HIDDEN}/PRJ/${tag}-${String(serial)}`}, '2097-98', ${o.orderId},
                ${o.accountId}, ${o.siteId}, 'farmer_pumps', 'none', 'standard', ${project},
                ${project === 'on_hold' ? `${HIDDEN} the bore ran dry` : null},
                ${ended ? `${HIDDEN} they went elsewhere` : null},
                ${spec.manager ?? null}, ${createdBy}, now() - interval '9 days', now() - interval '4 days')`;
      for (const [i, key] of ['survey', 'install', 'handover'].entries()) {
        await tx`insert into project_milestones (id, entity_id, project_id, position, key, title, state, done_at, done_by)
          values (${newId()}, ${entityId}, ${o.projectId}, ${i + 1}, ${key}, ${`Sold ${key}`},
                  ${i === 0 ? 'done' : 'open'}, ${i === 0 ? new Date() : null}, ${i === 0 ? createdBy : null})`;
      }
      await tx`insert into job_cost_entries (id, entity_id, project_id, so_id, type, amount, incurred_on, ref_type, ref_id, created_by)
        values (${newId()}, ${entityId}, ${o.projectId}, null, 'labour', 34567, current_date, 'manual',
                ${newId()}, ${createdBy})`;
    }),
  );
  made.push(o);
  return o;
}

/** A visit of the project's open step. */
export async function visitOf(
  o: SoldOrder,
  entityId: number,
  who: string,
  startsAt: Date,
  state: 'proposed' | 'confirmed',
): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at, ends_at,
                 state, confirmed_at, confirmed_by, proposed_by, created_by)
        select ${newId()}, ${entityId}, ${o.projectId}, pm.id, ${who}, ${startsAt},
               ${new Date(startsAt.getTime() + 7_200_000)}, ${state},
               ${state === 'confirmed' ? new Date() : null}, ${state === 'confirmed' ? who : null}, ${who}, ${who}
          from project_milestones pm where pm.project_id = ${o.projectId} and pm.key = 'install'`;
    }),
  );
}

/** Part of the delivery, or all of it, came back from the customer. */
export async function cameBack(
  o: SoldOrder,
  entityId: number,
  qty: number,
  by: string,
): Promise<void> {
  serial += 1;
  const id = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into stock_returns (id, entity_id, return_no, kind, dispatch_id, warehouse_id, reason, state,
                 received_at, created_by)
        values (${id}, ${entityId}, ${880_000 + serial}, 'customer', ${o.dispatchId}, ${newId()},
                ${`${HIDDEN} not wanted`}, 'received', now(), ${by})`;
      await tx`insert into stock_return_lines (id, entity_id, return_id, position, dispatch_line_id, item_id, qty, created_by)
        values (${newId()}, ${entityId}, ${id}, 1, ${o.dispatchLineId}, ${o.itemId}, ${qty}, ${by})`;
    }),
  );
}

/** The rows of the file, at its end. */
export async function removeSoldOrders(): Promise<void> {
  const orders = made.map((o) => o.orderId);
  const projects = made.map((o) => o.projectId);
  const accounts = made.map((o) => o.accountId);
  const dispatches = made.map((o) => o.dispatchId);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from notifications where subject_id in (
        select id from warranty_claims where sales_order_id = any(${orders}::uuid[]))`;
      await tx`delete from warranty_claims where sales_order_id = any(${orders}::uuid[])`;
      for (const table of ['job_cost_entries', 'schedule_slots', 'project_milestones']) {
        await tx`delete from ${tx(table)} where project_id = any(${projects}::uuid[])`;
      }
      await tx`delete from projects where id = any(${projects}::uuid[])`;
      await tx`delete from stock_return_lines where return_id in (
        select id from stock_returns where dispatch_id = any(${dispatches}::uuid[]))`;
      await tx`delete from stock_returns where dispatch_id = any(${dispatches}::uuid[])`;
      await tx`delete from dispatch_lines where dispatch_id = any(${dispatches}::uuid[])`;
      await tx`delete from dispatches where id = any(${dispatches}::uuid[])`;
      await tx`delete from sales_orders where id = any(${orders}::uuid[])`;
      await tx`delete from customer_merges where merged_account_id = any(${accounts}::uuid[])`;
      await tx`delete from opportunities where account_id = any(${accounts}::uuid[])`;
      await tx`delete from customer_sites where account_id = any(${accounts}::uuid[])`;
      await tx`delete from account_entities where account_id = any(${accounts}::uuid[])`;
      await tx`delete from accounts where id = any(${accounts}::uuid[])`;
      await tx`delete from items where id = any(${made.map((o) => o.itemId)}::uuid[])`;
    }),
  );
}
