import type { Principal, StaffRoleKey } from '@shakti/contracts';
import { asMigrator, roleId, type MigratorTx } from '@shakti/db/testing';
import {
  homeClaimsToPay,
  homeDealersOverLimit,
  homeMoneyWork,
} from '../../src/queries/home/accounts';
import { homeTallyHeld, homeTallyUnmatched, homeWhoToAsk } from '../../src/queries/home/accounts';
import { homeJob } from '../../src/queries/home/engineer';
import { homeAttendanceToDecide, homeLeaveAsked, homeRolesOf } from '../../src/queries/home/hr';
import {
  homeClaimsAtSupplier,
  homeCountsToCheck,
  homeDispatchesToSend,
  homeGoodsIn,
} from '../../src/queries/home/inventory';
import {
  homeApprovalsToSend,
  homeChecksToSign,
  homePapersToFile,
  homeSchedule,
  homeVisitsToBook,
} from '../../src/queries/home/project-manager';
import type { HomeCtx } from '../../src/queries/home/waiting';
import { listCountWork } from '../../src/queries/inventory/count-work';
import { listDispatchWork } from '../../src/queries/inventory/dispatch-work';
import { readInventoryHome } from '../../src/queries/inventory/home';
import { listRunningLow } from '../../src/queries/inventory/stock-lists';
import { readProjectBoard } from '../../src/queries/projects/project-board';

// The volume of the homes of the work (docs/runs/phase7/vs-home-work.md) and their measuring, for
// `home-explain.ts --work`: what those reads need beside its rows, in each of the four companies.

/** One company's rows, over those `home-explain.ts` made there by the maker `by`. */
export async function seedWork(
  tx: MigratorTx,
  e: number,
  { by, engineers, now }: { by: string; engineers: string[]; now: string },
): Promise<void> {
  const tag = `HX${String(e)}`;
  const hub = tx`(select id from warehouses where code = ${`${tag}A`})`;
  const other = tx`(select id from warehouses where code = ${`${tag}B`})`;
  const mine = tx`entity_id = ${e}::smallint and created_by = ${by}::uuid`;
  for (const id of engineers) {
    await tx`insert into user_entity_roles (id, user_id, entity_id, role_id)
      values (pg_temp.hx_id(), ${id}, ${e}, ${roleId('field_engineer')})`;
  }
  // Sixty orders on their way, twelve of them late, and a receipt for every one received.
  await tx`update purchase_orders
              set state = case when split_part(po_no, '/', 3)::int % 4 = 0 then 'partially_received' else 'sent' end,
                  expected_at = (${now}::timestamptz)::date + split_part(po_no, '/', 3)::int % 40 - 16
            where ${mine} and split_part(po_no, '/', 3)::int between 66 and 125`;
  await tx`insert into goods_receipts (id, entity_id, grn_no, po_id, warehouse_id, received_at, received_by, created_by)
    select pg_temp.hx_id(), ${e}::smallint, 'HX/' || p.id, p.id, ${hub},
           case when split_part(p.po_no, '/', 3)::int between 66 and 70 then ${now}::timestamptz - interval '1 hour'
                else p.created_at end, ${by}::uuid, ${by}::uuid
      from purchase_orders p
     where p.entity_id = ${e}::smallint and p.created_by = ${by}::uuid
       and (p.state in ('received', 'partially_received') or split_part(p.po_no, '/', 3)::int between 66 and 70)`;
  // Stock: 200 bins, 4,000 items with a balance in one of them, 800 reorder rules, 60 run low.
  await tx`insert into bins (id, warehouse_id, code, kind, created_by)
    select pg_temp.hx_id(), ${hub}, ${tag} || '-' || g, 'storage', ${by}::uuid from generate_series(1, 200) g`;
  await tx`create temp table stock_rows on commit drop as
    select i.id as item_id, row_number() over (order by i.sku) as g,
           (select b.id from bins b where b.warehouse_id = ${hub} and b.created_by = ${by}::uuid
             order by b.id offset (hashtext(i.sku) & 127) limit 1) as bin_id
      from items i where i.sku like 'HX-%' order by i.sku limit 4000`;
  await tx`insert into stock_balances (id, entity_id, warehouse_id, bin_id, item_id, qty_on_hand)
    select pg_temp.hx_id(), ${e}::smallint, ${hub}, bin_id, item_id, case when g <= 60 then 3 else 90 end
      from stock_rows`;
  await tx`insert into reorder_rules (id, entity_id, item_id, warehouse_id, reorder_level, reorder_qty, created_by)
    select pg_temp.hx_id(), ${e}::smallint, item_id, ${hub}, 20, 50, ${by}::uuid from stock_rows where g <= 800`;
  // Counts: 150 posted, one in review and one being counted, 400 lines each.
  await tx`create temp table count_rows on commit drop as
    select g, pg_temp.hx_id() as id, case when g = 1 then 'review' when g = 2 then 'counting' else 'posted' end as state
      from generate_series(1, 152) g`;
  await tx`insert into stock_counts (id, entity_id, warehouse_id, scope, state, started_by, started_at, submitted_at,
                                     posted_at, posted_by, post_note)
    select id, ${e}::smallint, case when g = 2 then ${other} else ${hub} end, 'hub', state, ${by}::uuid,
           ${now}::timestamptz - g * interval '4 days', case when state <> 'counting' then ${now}::timestamptz - g * interval '4 days' end,
           case when state = 'posted' then ${now}::timestamptz - g * interval '4 days' end,
           case when state = 'posted' then ${by}::uuid end, case when state = 'posted' then 'HX count' end
      from count_rows`;
  await tx`insert into stock_count_lines (id, entity_id, count_id, bin_id, item_id, expected_qty, counted_qty, counted_at, counted_by)
    select pg_temp.hx_id(), ${e}::smallint, c.id, s.bin_id, s.item_id, 3, case when c.g = 2 and s.g % 2 = 0 then null else 4 end,
           case when c.g = 2 and s.g % 2 = 0 then null else ${now}::timestamptz end,
           case when c.g = 2 and s.g % 2 = 0 then null else ${by}::uuid end
      from count_rows c join stock_rows s on s.g <= 400`;
  await tx`insert into warranty_claims (id, entity_id, claim_no, account_id, item_id, serial_id, reported_fault, state,
                                        state_changed_at, replacement_serial_id, vendor_id, supplier_rma_ref, settlement,
                                        rejected_reason, created_at, created_by)
    select pg_temp.hx_id(), ${e}::smallint, 'HX/' || a.id, a.id, pg_temp.hx_id(),
           case when g <= 15 then pg_temp.hx_id() end, 'Does not start', case when g <= 15 then 'rma_raised' else 'rejected' end,
           ${now}::timestamptz - g * interval '10 hours', case when g <= 15 then pg_temp.hx_id() end,
           case when g <= 15 then (select id from vendors where name = ${`${tag} vendor`}) end,
           case when g <= 15 then 'HX' end, null, case when g > 15 then 'Not covered' end,
           ${now}::timestamptz - g * interval '10 hours', ${by}::uuid
      from (select id, row_number() over () as g from accounts where created_by = ${by}::uuid limit 1500) a`;
  // Checks: every done step has one signed off, and forty open steps one that waits.
  const checklist = tx`(select id from checklists where entity_id = ${e}::smallint and published_by = ${by}::uuid)`;
  await tx`insert into checklists (id, entity_id, segment, step_key, version, items_json, published_by)
    values (pg_temp.hx_id(), ${e}, 'farmer_pumps', 'hx_step', 1, '[]'::jsonb, ${by})`;
  await tx`insert into qc_inspections (id, entity_id, project_id, milestone_id, checklist_id, answers_json, submitted_at,
                                       submitted_by, state, decided_at, decided_by)
    select pg_temp.hx_id(), ${e}::smallint, m.project_id, m.id, ${checklist}, '[]'::jsonb, m.done_at, ${engineers[0] ?? by}::uuid,
           'signed_off', m.done_at, ${by}::uuid
      from project_milestones m join projects p on p.id = m.project_id
     where p.entity_id = ${e}::smallint and p.created_by = ${by}::uuid and m.state = 'done' and m.position in (3, 6, 9)`;
  await tx`insert into qc_inspections (id, entity_id, project_id, milestone_id, checklist_id, answers_json, submitted_at,
                                       submitted_by)
    select pg_temp.hx_id(), ${e}::smallint, x.project_id, x.id, ${checklist}, '[]'::jsonb, ${now}::timestamptz - interval '1 day',
           ${engineers[0] ?? by}::uuid
      from (select distinct on (m.project_id) m.id, m.project_id
              from project_milestones m join projects p on p.id = m.project_id
             where p.entity_id = ${e}::smallint and p.created_by = ${by}::uuid and p.state = 'active' and m.state = 'open'
             order by m.project_id, m.position limit 40) x`;
  // Rooftops: 1,000, 150 of them under way, with their three approvals.
  await tx`create temp table roof_rows on commit drop as
    select row_number() over () as g, pg_temp.hx_id() as id, pg_temp.hx_id() as application_id, p.account_id, p.site_id, p.created_at as at
      from projects p where p.entity_id = ${e}::smallint and p.created_by = ${by}::uuid limit 1000`;
  await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id, segment, scheme, flow,
                                 state, state_changed_at, owner_id, created_at, created_by)
    select id, ${e}::smallint, ${tag} || '/R/' || g, '2026-27', pg_temp.hx_id(), account_id, site_id, 'residential_rooftop',
           'pm_surya_ghar', 'surya_ghar', case when g <= 150 then 'active' else 'completed' end, at, ${by}::uuid, at, ${by}::uuid
      from roof_rows`;
  await tx`insert into subsidy_applications (id, entity_id, project_id, state, state_changed_at, subsidy_credited_on, created_by)
    select application_id, ${e}::smallint, id,
           case when g > 150 then 'completed'
                else (array['portal_registration', 'feasibility', 'installation', 'net_metering', 'dbt_tracking'])[1 + g % 5] end,
           at, case when g > 150 then at::date end, ${by}::uuid
      from roof_rows`;
  await tx`insert into subsidy_gates (id, entity_id, application_id, project_id, gate, position, state, state_changed_at,
                                      submitted_at, submitted_by, decided_at, decided_by, rejection_reason)
    select pg_temp.hx_id(), ${e}::smallint, r.application_id, r.id, x.gate, x.n, s.state, r.at,
           case when s.state <> 'pending' then r.at end, case when s.state <> 'pending' then ${engineers[0] ?? by}::uuid end,
           case when s.state in ('approved', 'rejected') then r.at end,
           case when s.state in ('approved', 'rejected') then ${by}::uuid end,
           case when s.state = 'rejected' then 'The load was wrong' end
      from roof_rows r
      cross join (values ('portal_registration', 1), ('feasibility', 2), ('net_metering', 3)) as x(gate, n)
      cross join lateral (select case when r.g > 150 then 'approved'
                                      else (array['pending', 'submitted', 'rejected'])[1 + (r.g::int / 5) % 3] end as state) s`;
  // Papers: 3,000 asked for and filed, 30 waiting to be filed.
  await tx`create temp table ask_rows on commit drop as
    select r.g, n, pg_temp.hx_id() as id, r.id as project_id, r.account_id, r.at
      from roof_rows r cross join generate_series(1, 3) n`;
  await tx`insert into document_requests (id, entity_id, project_id, account_id, step_key, requirement_keys, requested_on,
                                          requested_at, requested_by, closed_at, close_reason)
    select id, ${e}::smallint, project_id, account_id, 'feasibility', array['electricity_bill']::text[], at::date - n, at, ${by}::uuid,
           case when g > 150 or n > 1 then at end, case when g > 150 or n > 1 then 'fulfilled' end from ask_rows`;
  await tx`insert into document_intakes (id, entity_id, request_id, project_id, account_id, thread_id, message_id, source_file_id,
                                         masked_file_id, document_id, sender_is_customer, state, classified_at, created_at, created_by)
    select pg_temp.hx_id(), ${e}::smallint, id, project_id, account_id, pg_temp.hx_id(), pg_temp.hx_id(), pg_temp.hx_id(), pg_temp.hx_id(),
           case when g <= 30 and n = 1 then null else pg_temp.hx_id() end, true,
           case when g <= 30 and n = 1 then 'masked' else 'ready' end, at, at, ${by}::uuid from ask_rows`;
  // Tally: 20,000 records and 5,000 purchases over two years, 100 with no order; a check a day.
  for (const table of ['tally_vouchers', 'tally_purchase_vouchers'] as const) {
    const bought = table === 'tally_purchase_vouchers';
    await tx`insert into ${tx(table)} (id, entity_id, tally_company, connector_id, guid, alter_id, type, type_name, voucher_no,
                                       voucher_date, party_name, amount, is_cancelled, is_optional, payload_json, state,
                                       state_changed_at, received_at, updated_at)
      select pg_temp.hx_id(), ${e}::smallint, ${`${tag} book`}, ${by}::uuid, ${tag} || ${table} || g, g,
             ${bought ? tx`'purchase'` : tx`(array['receipt', 'sales', 'credit_note'])[1 + g % 3]`}, 'HX', g::text,
             (${now}::timestamptz)::date - g / 28, 'HX party', 1000, false, false, '{}'::jsonb,
             case when g <= 60 then 'unlinked' else 'linked' end, ${now}::timestamptz - g * interval '50 minutes',
             ${now}::timestamptz - g * interval '50 minutes', ${now}::timestamptz
        from generate_series(1, ${bought ? 5_000 : 20_000}) g`;
  }
  await tx`insert into tally_snapshots (id, entity_id, tally_company, connector_id, as_of, from_date, guid_count, live, tombstoned,
                                        missing, reappeared, state, held_guids, compared_at, created_at)
    select pg_temp.hx_id(), ${e}::smallint, ${`${tag} book`}, ${by}::uuid, ${now}::timestamptz - g * interval '1 day',
           '2025-01-01', 10, 40, 0, 0, 0, case when g = 1 then 'held' else 'applied' end,
           case when g = 1 then array['a', 'b'] else '{}'::text[] end, ${now}::timestamptz - g * interval '1 day',
           ${now}::timestamptz - g * interval '1 day'
      from generate_series(1, 700) g`;
  // Reminders: three for each payment over two years, about 46,000, twelve of them today.
  await tx`insert into payment_reminders (id, entity_id, payment_milestone_id, sales_order_id, account_id, days_after_due,
                                          reminded_on, amount_due, with_upi, thread_id, message_id, created_by, created_at)
    select pg_temp.hx_id(), ${e}::smallint, m.id, m.sales_order_id, so.account_id, 3 * n,
           (so.confirmed_at + (m.seq * 9 + n) * interval '1 day')::date - 1, 50000, false, pg_temp.hx_id(), pg_temp.hx_id(),
           ${by}::uuid, so.confirmed_at
      from payment_milestones m join sales_orders so on so.id = m.sales_order_id cross join generate_series(1, 3) n
     where m.entity_id = ${e}::smallint and m.created_by = ${by}::uuid
        on conflict do nothing`;
  await tx`insert into payment_reminders (id, entity_id, payment_milestone_id, sales_order_id, account_id, days_after_due,
                                          reminded_on, amount_due, with_upi, thread_id, message_id, created_by, created_at)
    select pg_temp.hx_id(), ${e}::smallint, m.id, m.sales_order_id, so.account_id, 200, (${now}::timestamptz)::date, 50000, false,
           pg_temp.hx_id(), pg_temp.hx_id(), ${by}::uuid, ${now}::timestamptz - interval '1 hour'
      from payment_milestones m join sales_orders so on so.id = m.sales_order_id
     where m.entity_id = ${e}::smallint and m.created_by = ${by}::uuid and m.state = 'due' and so.account_type <> 'dealer'
     limit 12 on conflict do nothing`;
  // Attendance: a check-in in thirty was away from its site, all but twenty answered; corrections.
  await tx`update attendance_events set needs_review = true, within_geofence = false, distance_m = 2000
            where ${mine} and hashtext(id::text) % 30 = 0`;
  await tx`insert into attendance_event_reviews (id, entity_id, event_id, decision, decided_by, decided_at)
    select pg_temp.hx_id(), ${e}::smallint, x.id, 'accepted', ${by}::uuid, ${now}::timestamptz
      from (select id, row_number() over (order by occurred_at desc, id) as g from attendance_events
             where ${mine} and needs_review) x where x.g > 20`;
  await tx`insert into regularisations (id, entity_id, employee_id, on_date, check_out_at, reason, requested_by, state, decided_by,
                                        decided_at)
    select pg_temp.hx_id(), ${e}::smallint, p.id, (${now}::timestamptz)::date - n * 9, ${now}::timestamptz - n * interval '9 days',
           'Forgot to check out', p.id, case when n = 1 and p.g <= 10 then 'requested' else 'approved' end,
           case when n = 1 and p.g <= 10 then null else ${by}::uuid end,
           case when n = 1 and p.g <= 10 then null else ${now}::timestamptz end
      from (select id, row_number() over (order by name) as g from employees where ${mine}) p cross join generate_series(1, 6) n`;
  await tx`insert into leave_balances (id, entity_id, employee_id, leave_type_id, kind, days, reason, created_by)
    select pg_temp.hx_id(), ${e}::smallint, r.employee_id, r.leave_type_id, 'grant', 12, 'HX', ${by}::uuid
      from leave_requests r where r.entity_id = ${e}::smallint and r.requested_by = ${by}::uuid`;
  await tx`drop table stock_rows, count_rows, roof_rows, ask_rows`;
}

export const WORK_TABLES = [
  'user_entity_roles',
  'goods_receipts',
  'bins',
  'stock_balances',
  'reorder_rules',
  'stock_counts',
  'stock_count_lines',
  'warranty_claims',
  'checklists',
  'qc_inspections',
  'subsidy_applications',
  'subsidy_gates',
  'document_requests',
  'document_intakes',
  'tally_vouchers',
  'tally_purchase_vouchers',
  'tally_snapshots',
  'payment_reminders',
  'attendance_event_reviews',
  'regularisations',
  'leave_balances',
];

const made = 'created_by = $1';
export const WORK_REMOVALS = [
  "delete from user_entity_roles u using principals p where p.id = u.user_id and p.display_name like 'HX%' and $1::uuid is not null",
  `delete from leave_balances where ${made}`,
  'delete from regularisations r using employees e where e.id = r.employee_id and e.created_by = $1',
  'delete from attendance_event_reviews where decided_by = $1',
  `delete from payment_reminders where ${made}`,
  'delete from tally_snapshots where connector_id = $1',
  'delete from tally_vouchers where connector_id = $1',
  'delete from tally_purchase_vouchers where connector_id = $1',
  `delete from document_intakes where ${made}`,
  'delete from document_requests where requested_by = $1',
  'delete from subsidy_gates g using projects p where p.id = g.project_id and p.created_by = $1',
  `delete from subsidy_applications where ${made}`,
  'delete from qc_inspections q using projects p where p.id = q.project_id and p.created_by = $1',
  'delete from checklists where published_by = $1',
  `delete from warranty_claims where ${made}`,
  'delete from stock_count_lines l using stock_counts c where c.id = l.count_id and c.started_by = $1',
  'delete from stock_counts where started_by = $1',
  `delete from reorder_rules where ${made}`,
  "delete from stock_balances b using items i where i.id = b.item_id and i.sku like 'HX-%' and $1::uuid is not null",
  `delete from bins where ${made}`,
  `delete from goods_receipts where ${made}`,
];

type Measure = (
  label: string,
  who: Principal,
  query: (ctx: HomeCtx) => Promise<unknown>,
) => Promise<void>;

/** Each read of the six homes that is new here, and the areas' reads the page calls as they are. */
export async function measureWork(
  person: (role: StaffRoleKey, id?: string) => Promise<Principal>,
  measure: Measure,
  {
    here,
    now: NOW,
    engineer,
    out,
  }: { here: number; now: Date; engineer: string; out: (line: string) => void },
): Promise<void> {
  const store = await person('store_manager');
  const stock = await person('inventory_manager');
  const manager = await person('project_manager');
  const field = await person('field_engineer', engineer);
  const accounts = await person('accounts');
  const hr = await person('hr_admin');
  const [job] = await asMigrator(
    (m) => m<{ id: string }[]>`
      select p.id from projects p join project_assignments a on a.project_id = p.id
       where a.person_id = ${engineer} and p.entity_id = ${here} and p.state = 'active' limit 1`,
  );
  const [people] = await asMigrator(
    (m) => m<{ ids: string[] }[]>`
      select array(select id from employees where entity_id = ${here} and name like 'HX%' limit 20) as ids`,
  );
  await measure('homeGoodsIn (M14)', store, (c) => homeGoodsIn(c, NOW));
  await measure('listDispatchWork, ready', store, (c) =>
    listDispatchWork(c, { entityId: here, view: 'to_do', kind: 'ready', limit: 10 }, NOW),
  );
  await measure('listRunningLow (M15)', store, (c) =>
    listRunningLow(c, { entityId: here, limit: 3 }, NOW),
  );
  await measure('listCountWork (M16)', store, (c) =>
    listCountWork(c, { entityId: here, view: 'open', limit: 3 }),
  );
  await measure('homeDispatchesToSend', stock, (c) => homeDispatchesToSend(c, {}, NOW));
  await measure('homeCountsToCheck', stock, (c) => homeCountsToCheck(c));
  await measure('homeClaimsAtSupplier', stock, (c) => homeClaimsAtSupplier(c));
  await measure('readInventoryHome, not moving', stock, (c) =>
    readInventoryHome(c, { entityId: here, figures: ['toPick', 'noMovement'] }, NOW),
  );
  await measure('homeSchedule, today', manager, (c) => homeSchedule(c, {}, NOW));
  await measure('homeVisitsToBook', manager, (c) => homeVisitsToBook(c, {}, NOW));
  const checks = async () => {
    await measure('homeChecksToSign (M17)', manager, (c) => homeChecksToSign(c));
  };
  await checks();
  await measure('homeApprovalsToSend', manager, (c) => homeApprovalsToSend(c));
  await measure('homePapersToFile', manager, (c) => homePapersToFile(c));
  await measure('readProjectBoard, steps', manager, (c) =>
    readProjectBoard(c, { entityId: here, view: 'steps' }, NOW),
  );
  await measure('homeJob', field, (c) => homeJob(c, { projectId: job?.id ?? '' }));
  await measure('homeTallyUnmatched', accounts, (c) => homeTallyUnmatched(c));
  await measure('homeTallyHeld', accounts, (c) => homeTallyHeld(c));
  await measure('homeClaimsToPay', accounts, (c) => homeClaimsToPay(c));
  await measure('homeWhoToAsk (M19)', accounts, (c) => homeWhoToAsk(c, NOW));
  const money = async () => {
    await measure('homeMoneyWork (M20, M21)', accounts, (c) => homeMoneyWork(c, NOW));
  };
  await money();
  await measure('homeDealersOverLimit (M22)', accounts, (c) => homeDealersOverLimit(c, {}, NOW));
  await measure('homeLeaveAsked (M23)', hr, (c) => homeLeaveAsked(c));
  await measure('homeAttendanceToDecide', hr, (c) => homeAttendanceToDecide(c));
  await measure('homeRolesOf', hr, (c) => homeRolesOf(c, { employeeIds: people?.ids ?? [] }));
  if (!process.argv.includes('--indexes')) return;
  out(
    '\n##### with I3 qc_inspections (entity_id, submitted_at) where submitted, I4 payment_reminders (entity_id, reminded_on)',
  );
  await asMigrator(async (m) => {
    await m`create index hx_i3 on qc_inspections (entity_id, submitted_at) where state = 'submitted'`;
    await m`create index hx_i4 on payment_reminders (entity_id, reminded_on)`;
    await m`vacuum (analyze) qc_inspections, payment_reminders`;
  });
  await checks();
  await money();
}
