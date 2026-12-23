// The plans and times of Home's day at volume (docs/runs/phase7/vs-home.md):
// `pnpm --filter @shakti/domain exec tsx tests/spike/home-explain.ts` (`--plans` prints every plan
// whole). In ONE transaction of the migrator's connection, rolled back at the end, it fills the four
// companies with made-up rows, each with 50,000 leads over two years (100,000 calls, 55,000
// callbacks), 10,000 quotes, 8,000 orders with their payments, 4,000 projects with nine steps, 10,000
// visits, 8,000 dispatches, 2,000 purchase orders, 10,000 chats and 250 people with 60 days of
// check-ins, takes statistics, and runs each read as `app_user` with a person's own settings, so
// every policy applies. For each it prints the time of the read, and for each statement of it
// `EXPLAIN (ANALYZE, BUFFERS)`: its time, the buffers and what was scanned. Then it makes the
// indexes the brief weighs (I1, I2) and runs the reads they serve again. Local database only
// (the helpers refuse any other host), and nothing of it stays. Not part of CI.
import { newId, serializeGrants, type Principal, type StaffRoleKey } from '@shakti/contracts';
import type { RequestTx } from '@shakti/db';
import { asMigrator, principalFor, tierId, type MigratorTx } from '@shakti/db/testing';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { istCalendarDate } from '../../src/numbering/financial-year';
import * as calls from '../../src/queries/home/calls';
import * as converter from '../../src/queries/home/converter';
import * as goods from '../../src/queries/home/goods';
import * as orders from '../../src/queries/home/orders';
import { homePastDue } from '../../src/queries/home/past-due';
import { homePeople } from '../../src/queries/home/people';
import * as projects from '../../src/queries/home/projects';
import type { HomeCtx } from '../../src/queries/home/waiting';
import { homeWeek } from '../../src/queries/home/week';

const COMPANIES = [1, 2, 3, 4];
/** The company whose people read. */
const HERE = 1;
const RUNS = 7;
const PLANS = process.argv.includes('--plans');
/** 11:30 in India today. */
const NOW = new Date(`${istCalendarDate(new Date())}T11:30:00+05:30`);
const FARMER = '01990000-0000-7000-8000-000000000401';
const ACCOUNTS_ROLES = ['tele_caller_cc', 'tele_caller_lc'] as const;

const out = (line: string) => process.stdout.write(`${line}\n`);

interface Staff {
  callers: string[];
  converters: string[];
  team: string;
  engineers: string[];
}

async function seedCompany(tx: MigratorTx, e: number, staff: Staff, by: string): Promise<void> {
  const now = NOW.toISOString();
  const owners = [...staff.callers, ...staff.converters];
  const tag = `HX${String(e)}`;
  // Leads: 50,000 over two years, the newest at g = 1; one in ten and those of the last two days open.
  await tx`create temp table lead_rows on commit drop as
    select g, gen_random_uuid() as id, gen_random_uuid() as account_id, gen_random_uuid() as site_id,
           ${now}::timestamptz - g * interval '21 minutes' as at,
           (g % 10 = 0 or g <= 140) as open,
           case when (g % 10 = 0 or g <= 140) and g % 50 = 0 then null
                else (${owners}::uuid[])[1 + g % ${owners.length}] end as owner_id
      from generate_series(1, 50000) g`;
  await tx`insert into accounts (id, type, name, created_by)
    select account_id, 'farm', ${tag} || ' farmer ' || g, ${by}::uuid from lead_rows`;
  await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
    select gen_random_uuid(), account_id, ${e}::smallint, owner_id, ${staff.team}::uuid, ${by}::uuid from lead_rows`;
  await tx`insert into customer_sites (id, account_id, type, village, created_by)
    select site_id, account_id, 'borewell', 'Village ' || g % 900, ${by}::uuid from lead_rows`;
  await tx`insert into opportunities (id, entity_id, account_id, site_id, pipeline_id, stage_id, owner_id, team_id,
                                      state, locked_until, created_at, updated_at, created_by)
    select id, ${e}::smallint, account_id, site_id, ${FARMER}::uuid,
           (select s.id from pipeline_stages s where s.pipeline_id = ${FARMER}::uuid and s.kind = 'open'
             order by s.position limit 1),
           owner_id, ${staff.team}::uuid, case when open then 'open' when g % 3 = 0 then 'won' else 'lost' end,
           case when g % 40 = 0 then ${now}::timestamptz + interval '1 day' end, at, at, ${by}::uuid
      from lead_rows`;
  // Two calls a lead but for one open lead in twenty, which has none; the first within 3 hours.
  await tx`insert into calls (id, entity_id, opportunity_id, caller_id, direction, number_series, disposition_id,
                              attempt_no, started_at)
    select gen_random_uuid(), ${e}::smallint, l.id, (${staff.callers}::uuid[])[1 + l.g % ${staff.callers.length}],
           'outbound', 'manual',
           (select d.id from call_dispositions d where d.entity_id is null and d.segment is null
             order by d.position limit 1),
           n, l.at + (1 + (l.g * 7) % 180) * interval '1 minute' + (n - 1) * interval '1 day'
      from lead_rows l cross join generate_series(1, 2) n
     where l.owner_id is not null and not (l.open and l.g % 20 = 0)
       and l.at + (1 + (l.g * 7) % 180) * interval '1 minute' + (n - 1) * interval '1 day' < ${now}::timestamptz`;
  // One done callback a lead of the past, and one open a lead still open, due over fifteen days.
  await tx`insert into tasks (id, entity_id, opportunity_id, account_id, assignee_id, team_id, kind, due_at, state,
                              done_at, created_by)
    select gen_random_uuid(), ${e}::smallint, id, account_id, owner_id, ${staff.team}::uuid, 'callback', at + interval '1 day',
           'done', at + interval '1 day', ${by}::uuid
      from lead_rows where owner_id is not null
    union all
    select gen_random_uuid(), ${e}::smallint, id, account_id, owner_id, ${staff.team}::uuid, 'callback',
           ${now}::timestamptz + ((g * 37) % 21600 - 7200) * interval '1 minute', 'open', null, ${by}::uuid
      from lead_rows where open and owner_id is not null`;
  await tx`insert into whatsapp_threads (id, entity_id, channel_id, account_id, opportunity_id, needs_reply,
                                         last_inbound_at, created_by)
    select gen_random_uuid(), ${e}::smallint, gen_random_uuid(), account_id, id, g <= 4000 and g % 50 = 0,
           at + interval '1 minute', ${by}::uuid
      from lead_rows where g % 5 = 0`;
  // Quotes: 10,000, those of the last fifteen days still open.
  await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, site_id, tier_id, price_list_id,
                               scheme, place_of_supply_state, supply_kind, valid_until, state, accepted_via, sent_at,
                               subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by, created_at)
    select gen_random_uuid(), ${e}::smallint, ${tag} || '/Q/' || g, '2026-27', id, account_id, site_id, ${tierId('retail')}::uuid,
           gen_random_uuid(), 'none', '08', 'intra', at + interval '15 days',
           case when at > ${now}::timestamptz - interval '15 days' then (case when g % 25 = 0 then 'draft' else 'sent' end)
                when g % 15 = 0 then 'accepted' else 'expired' end,
           case when at <= ${now}::timestamptz - interval '15 days' and g % 15 = 0 then 'whatsapp_reply' end,
           at, 100000, 0, 0, 0, 0, 0, 100000, ${by}::uuid, at
      from lead_rows where g % 5 = 0`;
  // Dealers: 300, each with terms and a figure of what they owe.
  await tx`create temp table dealer_rows on commit drop as
    select g, gen_random_uuid() as id from generate_series(1, 300) g`;
  await tx`insert into accounts (id, type, name, created_by)
    select id, 'dealer', ${tag} || ' dealer ' || g, ${by}::uuid from dealer_rows`;
  await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
    select gen_random_uuid(), id, ${e}::smallint, (${staff.converters}::uuid[])[1 + g % ${staff.converters.length}],
           ${staff.team}::uuid, ${by}::uuid from dealer_rows`;
  await tx`insert into dealer_terms (id, entity_id, account_id, credit_limit, credit_days, created_by)
    select gen_random_uuid(), ${e}::smallint, id, 200000, 30, ${by}::uuid from dealer_rows`;
  await tx`insert into dealer_outstanding (id, entity_id, account_id, outstanding, as_of, entered_by)
    select gen_random_uuid(), ${e}::smallint, id, 150000, ${istCalendarDate(NOW)}::date, ${by}::uuid from dealer_rows`;
  // Orders: 8,000 over two years, one in five a dealer's, sixty drafts held and 200 not.
  await tx`create temp table order_rows on commit drop as
    select o.g, gen_random_uuid() as id, gen_random_uuid() as project_id, o.g % 5 = 0 as dealer,
           case when o.g % 5 = 0 then d.id else l.account_id end as account_id,
           case when o.g % 5 <> 0 then l.id end as lead_id, case when o.g % 5 <> 0 then l.site_id end as site_id,
           ${now}::timestamptz - o.g * interval '130 minutes' as at,
           case when o.g > 7940 then 'held' when o.g > 7740 then 'draft' else 'confirmed' end as part
      from generate_series(1, 8000) o(g)
      join dealer_rows d on d.g = 1 + o.g % 300
      join lead_rows l on l.g = o.g * 6 + 1`;
  await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, account_type, site_id,
                                     tier_id, place_of_supply_state, supply_kind, state, confirmed_at, confirmed_by,
                                     credit_held_at, credit_hold_reason, credit_hold_json, subtotal, cgst, sgst, igst,
                                     tax_total, round_off, grand_total, created_by, created_at)
    select id, ${e}::smallint, ${tag} || '/S/' || g, '2026-27', case when not dealer then gen_random_uuid() end, lead_id, account_id,
           case when dealer then 'dealer' else 'farm' end, site_id, ${tierId('retail')}::uuid, '08', 'intra',
           case when part <> 'confirmed' then 'draft' when g < 1300 then 'confirmed' else 'closed' end,
           case when part = 'confirmed' then at end, case when part = 'confirmed' then ${by}::uuid end,
           case when part = 'held' then ${now}::timestamptz - g % 40 * interval '1 hour' end,
           case when part = 'held' then 'credit_limit_exceeded' end, case when part = 'held' then '{}'::jsonb end,
           100000, 0, 0, 0, 0, 0, 100000, ${by}::uuid, at
      from order_rows`;
  // Two payments an order: the last four months' second still open, one in three past its date.
  await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount, paid_amount, due_rule,
                                           state, due_on, created_by)
    select gen_random_uuid(), ${e}::smallint, id, n, 'part_' || n, 'Part ' || n, 50000,
           case when n = 2 and g < 1300 then 0 else 50000 end, 'on_confirmation',
           case when n = 2 and g < 1300 then 'due' else 'paid' end,
           (${now}::timestamptz)::date + case when g % 3 = 0 then -(g % 110) - 1 else g % 40 end, ${by}::uuid
      from order_rows cross join generate_series(1, 2) n where part = 'confirmed'`;
  // Projects: 4,000, 300 in progress, with nine steps each.
  await tx`create temp table project_rows on commit drop as
    select g, project_id as id, id as order_id, account_id, site_id, at, g <= 600 as active
      from order_rows where g % 2 = 1`;
  await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id, segment, scheme, flow,
                                 state, state_changed_at, owner_id, created_at, created_by)
    select id, ${e}::smallint, ${tag} || '/P/' || g, '2026-27', order_id, account_id, coalesce(site_id, gen_random_uuid()),
           'farmer_pumps', 'none', 'standard', case when active then 'active' else 'completed' end, at, ${by}::uuid, at, ${by}::uuid
      from project_rows`;
  await tx`insert into project_milestones (id, entity_id, project_id, position, key, state, done_at, done_by)
    select gen_random_uuid(), ${e}::smallint, id, n, 'step_' || n,
           case when active and n > 1 + g % 8 then 'open' else 'done' end,
           case when active and n > 1 + g % 8 then null else least(at + n * interval '2 days', ${now}::timestamptz) end,
           case when active and n > 1 + g % 8 then null else ${by}::uuid end
      from project_rows cross join generate_series(1, 9) n`;
  await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
    select gen_random_uuid(), ${e}::smallint, id, (${staff.engineers}::uuid[])[1 + g % ${staff.engineers.length}], ${by}::uuid
      from project_rows`;
  // Visits: 10,000 over two years and three weeks ahead, about fourteen a day.
  await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at, ends_at, state,
                                       proposed_by, confirmed_at, confirmed_by, done_at, done_by, created_by)
    select gen_random_uuid(), ${e}::smallint, p.id,
           (select m.id from project_milestones m where m.project_id = p.id order by m.state desc, m.position limit 1),
           (${staff.engineers}::uuid[])[1 + p.g % ${staff.engineers.length}], v.at, v.at + interval '1 hour',
           case when v.at < ${now}::timestamptz then 'done' else 'confirmed' end, ${by}::uuid, v.at - interval '3 days', ${by}::uuid,
           case when v.at < ${now}::timestamptz then v.at + interval '1 hour' end,
           case when v.at < ${now}::timestamptz then ${by}::uuid end, ${by}::uuid
      from (select n, ${now}::timestamptz + interval '21 days' - n * interval '105 minutes' as at
              from generate_series(1, 10000) n) v
      join project_rows p on p.g = 1 + 2 * (v.n % 300)`;
  // Dispatches: 8,000 over two years, 40 ready and 50 on the road.
  const [hub, other] = [newId(), newId()];
  await tx`insert into warehouses (id, code, name, kind, state_code, pin_code, created_by) values
    (${hub}::uuid, ${`${tag}A`}, ${`${tag} hub`}, 'godown', '08', '302001', ${by}::uuid),
    (${other}::uuid, ${`${tag}B`}, ${`${tag} other hub`}, 'godown', '08', '302002', ${by}::uuid)`;
  await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id, to_warehouse_id,
                                   state, state_changed_at, consignment_value, departed_at, delivered_at,
                                   arrival_photo_file_id, created_at, created_by)
    select gen_random_uuid(), ${e}::smallint, 1000000 + g, case when g % 10 = 0 then 'collect' else 'delivery' end, id, ${hub}::uuid, null,
           s.state, at, case when g % 2 = 0 then 120000 else 9000 end,
           case when s.state <> 'ready' then at end,
           case when s.state = 'delivered' then least(at + interval '5 hours', ${now}::timestamptz) end,
           case when s.state = 'delivered' then gen_random_uuid() end, at, ${by}::uuid
      from order_rows
      cross join lateral (select case when g <= 40 then 'ready' when g <= 90 then 'in_transit'
                                      else 'delivered' end as state) s`;
  await tx`insert into eway_bills (id, entity_id, dispatch_id, ewb_no, valid_from, valid_until, linked_ref_type, linked_ref,
                                   recorded_by)
    select gen_random_uuid(), ${e}::smallint, d.id, (300000000000 + ${e}::smallint * 100000000 + d.dispatch_no)::text, d.created_at,
           d.created_at + interval '1 day', 'challan', 'HX', ${by}::uuid
      from dispatches d where d.entity_id = ${e}::smallint and d.consignment_value > 50000 and d.dispatch_no % 8 <> 0`;
  // Purchase orders: 2,000 with four lines and their rates, 25 waiting for approval.
  await tx`create temp table po_rows on commit drop as
    select g, gen_random_uuid() as id, ${now}::timestamptz - g * interval '8 hours' as at
      from generate_series(1, 2000) g`;
  const vendor = newId();
  await tx`insert into vendors (id, name, created_by) values (${vendor}::uuid, ${`${tag} vendor`}, ${by}::uuid)`;
  await tx`insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id, state, source, drafted_by,
                                        approved_by, approved_at, sent_at, sent_via, vendor_state_code,
                                        place_of_supply_state_code, created_at, created_by)
    select id, ${e}::smallint, ${tag} || '/PO/' || g, ${vendor}::uuid, ${hub}::uuid, case when g <= 25 then 'draft' else 'received' end, 'manual',
           ${by}::uuid, case when g > 25 then ${by}::uuid end, case when g > 25 then at end,
           case when g > 25 then at end, case when g > 25 then 'email' end, '08', '08', at, ${by}::uuid
      from po_rows`;
  await tx`with l as (
      insert into po_lines (id, po_id, entity_id, line_no, item_id, qty, qty_received, purchase_unit, unit_factor, hsn,
                            tax_rate_id, tax_rate_pct, created_by)
      select gen_random_uuid(), id, ${e}::smallint, n, gen_random_uuid(), 10, case when g <= 25 then 0 else 10 end, 'nos', 1, '8413',
             gen_random_uuid(), 18, ${by}::uuid
        from po_rows cross join generate_series(1, 4) n
      returning id)
    insert into po_line_rates (po_line_id, entity_id, unit_rate, amount, created_by)
    select id, ${e}::smallint, 1000, 10000, ${by}::uuid from l`;
  // People: 250 with a shift, two check-ins a day for 60 days (one in twenty not in today), leave.
  const shift = newId();
  await tx`insert into shifts (id, entity_id, name, start_time, end_time, lunch_min, grace_min, weekly_off_days, created_by)
    values (${shift}::uuid, ${e}::smallint, ${`${tag} day`}, '09:30', '18:00', 60, 15, '{7}', ${by}::uuid)`;
  await tx`create temp table person_rows on commit drop as
    select g, gen_random_uuid() as id from generate_series(1, 250) g`;
  await tx`insert into employees (id, entity_id, name, shift_id, joined_on, active, created_by)
    select id, ${e}::smallint, ${tag} || ' person ' || lpad(g::text, 3, '0'), ${shift}::uuid, '2024-01-01', true, ${by}::uuid from person_rows`;
  await tx`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat, lng, accuracy_m, distance_m,
                                          within_geofence, needs_review, selfie_file_id, created_by)
    select gen_random_uuid(), ${e}::smallint, p.id, case when n = 1 then 'office_in' else 'office_out' end,
           ${now}::timestamptz - day * interval '1 day' - interval '2 hours' + (n - 1) * interval '8 hours',
           26.9, 75.8, 10, 5, true, false, gen_random_uuid(), ${by}::uuid
      from person_rows p cross join generate_series(0, 59) day cross join generate_series(1, 2) n
     where not (day = 0 and (n = 2 or p.g % 20 = 0))`;
  await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date, days, state,
                                       requested_by, decided_by, decided_at)
    select gen_random_uuid(), ${e}::smallint, p.id, gen_random_uuid(), (${now}::timestamptz)::date - n * 40,
           (${now}::timestamptz)::date - n * 40 + 1, 2, 'approved', ${by}::uuid, ${by}::uuid, ${now}::timestamptz
      from person_rows p cross join generate_series(0, 7) n where p.g % 10 = 0 or n > 0`;
  await tx`drop table lead_rows, dealer_rows, order_rows, project_rows, po_rows, person_rows`;
}

const TABLES = [
  'accounts',
  'account_entities',
  'customer_sites',
  'opportunities',
  'calls',
  'tasks',
  'whatsapp_threads',
  'quotes',
  'sales_orders',
  'payment_milestones',
  'dealer_terms',
  'dealer_outstanding',
  'projects',
  'project_milestones',
  'project_assignments',
  'schedule_slots',
  'dispatches',
  'eway_bills',
  'purchase_orders',
  'po_lines',
  'po_line_rates',
  'employees',
  'attendance_events',
  'leave_requests',
  'items',
  'price_lists',
  'price_list_items',
  'principals',
];

/** Catalogue and prices: 5,000 items and, a tier, a list not yet live short of 100 of them. */
async function seedPrices(tx: MigratorTx, by: string): Promise<void> {
  await tx`insert into items (id, sku, name, category, hsn)
    select gen_random_uuid(), 'HX-' || g, 'Volume item ' || g, 'pump', '8413' from generate_series(1, 5000) g`;
  for (const e of [null, ...COMPANIES]) {
    const list = newId();
    await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, created_by)
      values (${list}, ${tierId('retail')}, ${e}, ${9000 + (e ?? 0)}, ${istCalendarDate(NOW)}, ${by})`;
    await tx`insert into price_list_items (id, price_list_id, item_id, price)
      select gen_random_uuid(), ${list}, i.id, 1000 from items i where i.sku like 'HX-%' and i.sku not like 'HX-49%'`;
  }
}

/** Node of an `EXPLAIN (FORMAT JSON)` plan, as far as the summary reads it. */
interface PlanNode {
  'Node Type': string;
  'Relation Name'?: string;
  'Index Name'?: string;
  'Actual Rows': number;
  'Actual Loops': number;
  'Rows Removed by Filter'?: number;
  Plans?: PlanNode[];
}

/** What a plan scans: each index or table once, with the rows it read. */
function scans(node: PlanNode, into = new Map<string, number>()): Map<string, number> {
  const [relation, index] = [node['Relation Name'], node['Index Name']];
  if (relation !== undefined || index !== undefined) {
    const label = index ?? `SEQ ${relation ?? ''}`;
    const read =
      (node['Actual Rows'] + (node['Rows Removed by Filter'] ?? 0)) * node['Actual Loops'];
    into.set(label, (into.get(label) ?? 0) + Math.round(read));
  }
  for (const child of node.Plans ?? []) scans(child, into);
  return into;
}

interface Explained {
  'QUERY PLAN': {
    Plan: PlanNode & { 'Shared Hit Blocks': number; 'Shared Read Blocks': number };
    'Execution Time': number;
    'Planning Time': number;
  }[];
}

async function main(): Promise<void> {
  await asMigrator(async (m) => {
    // As drizzle sets its own connection up: times and dates come back as the text they are.
    for (const type of ['1184', '1082', '1083', '1114', '1182', '1185', '1115', '1231']) {
      m.options.parsers[type as never] = ((v: string) => v) as never;
    }
    const rolledBack = new Error('rolled back');
    await m
      .begin(async (tx) => {
        await run(tx);
        throw rolledBack;
      })
      .catch((e: unknown) => {
        if (e !== rolledBack) throw e;
      });
    const [left] = await m<
      { n: number }[]
    >`select count(*)::int as n from accounts where name like 'HX%'`;
    out(`\nrolled back: ${String(left?.n ?? -1)} volume rows left`);
  });
}

async function run(tx: MigratorTx): Promise<void> {
  const by = newId();
  const person = (role: StaffRoleKey, id: string, teamId?: string): Principal =>
    principalFor(role, [HERE], { id, ...(teamId === undefined ? {} : { teamId }) });
  await tx`set local session_replication_role = replica`;
  await tx`set local work_mem = '64MB'`;
  await tx`insert into principals (id, kind, display_name) values (${by}, 'user', 'HX manager')`;
  const staff = new Map<number, Staff>();
  const started = performance.now();
  for (const e of COMPANIES) {
    const make = (n: number) => Array.from({ length: n }, () => newId());
    const s: Staff = { callers: make(12), converters: make(4), engineers: make(10), team: newId() };
    staff.set(e, s);
    for (const [i, id] of [...s.callers, ...s.converters, ...s.engineers].entries()) {
      await tx`insert into principals (id, kind, display_name)
        values (${id}, 'user', ${`HX${String(e)} staff ${String(i)}`})`;
    }
    await tx`insert into teams (id, entity_id, name) values (${s.team}, ${e}, ${`HX${String(e)} team`})`;
    await seedCompany(tx, e, s, by);
  }
  await seedPrices(tx, by);
  await tx`update pipelines set first_contact_sla_minutes = 60 where id = ${FARMER}`;
  await tx`reset work_mem`;
  await tx.unsafe(`analyze ${TABLES.join(', ')}`);
  out(`rows made and analysed in ${((performance.now() - started) / 1000).toFixed(0)} s`);
  for (const table of TABLES) {
    const [n] = await tx.unsafe<{ n: number }[]>(`select count(*)::int as n from ${table}`);
    out(`  ${table}: ${String(n?.n ?? 0)}`);
  }

  const here = staff.get(HERE);
  if (here === undefined) throw new Error('no staff');
  const id = (list: readonly string[]) => list[0] ?? '';
  const exec = person('executive', newId());
  const gm = person('general_manager', newId());
  const lead = person('sales_team_lead', newId(), here.team);
  const cc = person(ACCOUNTS_ROLES[0], id(here.callers), here.team);
  const lc = person(ACCOUNTS_ROLES[1], id(here.converters), here.team);
  const engineer = person('field_engineer', id(here.engineers));
  const accounts = person('accounts', newId());
  const hr = person('hr_admin', newId());

  // Every statement a read makes, as its text and its values.
  let statements: { text: string; values: unknown[] }[] = [];
  const db = drizzle(async (text, values, method) => {
    statements.push({ text, values });
    const query = tx.unsafe(text, values as never[]);
    const rows = method === 'all' ? await query.values() : await query;
    return Object.assign([...rows], { rows: [...rows] });
  }) as unknown as RequestTx;

  const measure = async (
    label: string,
    who: Principal,
    query: (ctx: HomeCtx) => Promise<unknown>,
  ): Promise<void> => {
    await tx`set local session_replication_role = origin`;
    await tx`set local role app_user`;
    await tx`select set_config('app.user_id', ${who.id}, true),
                    set_config('app.entity_ids', ${`{${String(HERE)}}`}, true),
                    set_config('app.role', ${who.roleKey}, true),
                    set_config('app.permissions', ${serializeGrants(who.permissions)}, true),
                    set_config('app.team_id', ${who.teamId ?? ''}, true),
                    set_config('DateStyle', 'ISO, YMD', true)`;
    const ctx: HomeCtx = { tx: db, principal: who, entityIds: [HERE] };
    const times: number[] = [];
    let answer: unknown;
    for (let i = 0; i < RUNS; i += 1) {
      statements = [];
      const t = performance.now();
      answer = await query(ctx);
      times.push(performance.now() - t);
    }
    times.sort((x, y) => x - y);
    const made = statements;
    out(
      `\n=== ${label} (${who.roleKey}): ${String(made.length)} statements, ` +
        `p50 ${(times[RUNS >> 1] ?? 0).toFixed(1)} ms, longest ${(times.at(-1) ?? 0).toFixed(1)} ms`,
    );
    out(`    answer ${JSON.stringify(answer).slice(0, 260)}`);
    for (const s of made) {
      const [row] = (await tx.unsafe(
        `explain (analyze, buffers, format json) ${s.text}`,
        s.values as never[],
      )) as unknown as Explained[];
      const plan = row?.['QUERY PLAN'][0];
      if (plan === undefined) continue;
      const read = [...scans(plan.Plan)].map(([k, n]) => `${k} ${String(n)}`).join(', ');
      out(
        `  - ${plan['Execution Time'].toFixed(1)} ms (planning ${plan['Planning Time'].toFixed(1)}), ` +
          `${String(plan.Plan['Shared Hit Blocks'])} hit ${String(plan.Plan['Shared Read Blocks'])} read: ${read}`,
      );
      if (PLANS) {
        const lines = (await tx.unsafe(
          `explain (analyze, buffers) ${s.text}`,
          s.values as never[],
        )) as unknown as { 'QUERY PLAN': string }[];
        for (const l of lines) out(`      ${l['QUERY PLAN']}`);
      }
    }
    await tx`reset role`;
  };

  await measure('homeCallbacks', cc, (c) => calls.homeCallbacks(c, NOW));
  await measure('homeTeamCallbacks', lead, (c) => calls.homeTeamCallbacks(c, NOW));
  await measure('homeTeamCallbacks', gm, (c) => calls.homeTeamCallbacks(c, NOW));
  await measure('homeChatsWaiting', cc, (c) => calls.homeChatsWaiting(c));
  await measure('homeChatsWaiting', gm, (c) => calls.homeChatsWaiting(c));
  await measure('homeLateFirstCalls', gm, (c) => calls.homeLateFirstCalls(c, {}, NOW));
  await measure('homeLateFirstCalls', lead, (c) => calls.homeLateFirstCalls(c, {}, NOW));
  await measure('homeLeadsWithoutOwner', gm, (c) => calls.homeLeadsWithoutOwner(c));
  await measure('homeLeadsHandedOver', lc, (c) => converter.homeLeadsHandedOver(c, {}, NOW));
  await measure('homeQuotesToday', lc, (c) => converter.homeQuotesToday(c, {}, NOW));
  await measure('homeQuotesUnanswered', lc, (c) => converter.homeQuotesUnanswered(c, {}, NOW));
  await measure('homeOrdersPaymentLate', lc, (c) => converter.homeOrdersPaymentLate(c, {}, NOW));
  await measure('homeHeldOrders', exec, (c) => orders.homeHeldOrders(c, {}, NOW));
  await measure('homeOrdersByDay', exec, (c) => orders.homeOrdersByDay(c, NOW));
  await measure('homeUnpricedLists', exec, (c) => orders.homeUnpricedLists(c, {}, NOW));
  await measure('homePastDue', exec, (c) => homePastDue(c, {}, NOW));
  await measure('homePastDue', lc, (c) => homePastDue(c, {}, NOW));
  await measure('homeLateProjects', gm, (c) => projects.homeLateProjects(c, {}, NOW));
  await measure('homeVisits', gm, (c) => projects.homeVisits(c, NOW));
  await measure('homeOwnVisits', engineer, (c) => projects.homeOwnVisits(c, NOW));
  await measure('homeDispatches', gm, (c) => goods.homeDispatches(c, NOW));
  await measure('homeDispatchesWithoutEway', accounts, (c) => goods.homeDispatchesWithoutEway(c));
  await measure('homeDispatchesToCollect', gm, (c) => goods.homeDispatchesToCollect(c));
  await measure('homePurchaseOrdersToApprove', exec, (c) =>
    goods.homePurchaseOrdersToApprove(c, {}, NOW),
  );
  await measure('homeWeek', gm, (c) => homeWeek(c, NOW));
  await measure('homePeople', hr, (c) => homePeople(c, {}, NOW));

  out(
    '\n##### with I1 dispatches (entity_id, delivered_at) and I2 sales_orders (entity_id, credit_held_at)',
  );
  await tx`create index hx_i1 on dispatches (entity_id, delivered_at) where state = 'delivered'`;
  await tx`create index hx_i2 on sales_orders (entity_id, credit_held_at)
            where state = 'draft' and credit_held_at is not null`;
  await tx`analyze dispatches, sales_orders`;
  await measure('homeHeldOrders', exec, (c) => orders.homeHeldOrders(c, {}, NOW));
  await measure('homeDispatches', gm, (c) => goods.homeDispatches(c, NOW));
  await measure('homeWeek', gm, (c) => homeWeek(c, NOW));
}

await main();
