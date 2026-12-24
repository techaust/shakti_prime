// The project screens' reads at volume (docs/runs/phase7/vs-projects.md, points 1 to 6, 15 and 16):
// `pnpm --filter @shakti/domain exec tsx tests/spike/project-board-explain.ts`.
// Fills the local database with 10,000 made-up projects over the four companies (numbers under
// `PBX/`), 6,000 of a standard flow and 4,000 rooftops, 80 % in progress and 5 % on hold, each on an
// order, a customer and a site of its own, with rows in every table the reads lean on: steps,
// subsidy flows and approvals, visits, checks, papers filed, asked for and waiting, dispatches and
// assignments; and one Field Engineer on 12 of them. Then prints `EXPLAIN (ANALYZE, BUFFERS)` under
// the policies and the time of each whole read, the third run of each. Removes what it made at the
// end. Local database only (prepareDatabase refuses any other host). Not part of CI.
import type { Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
  tierId,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { ownProjectIds, ownProjectIdsQuery } from '../../src/queries/projects/list-projects';
import {
  boardPeopleQuery,
  finishedCountQuery,
  finishedProjectsQuery,
  listContracts,
  listFinishedProjects,
  readProjectBoard,
  readProjectWait,
} from '../../src/queries/projects/project-board';
import { projectFactsQuery, type ProjectScope } from '../../src/queries/projects/project-facts';
import { filedPapersQuery, readProjectPapers } from '../../src/queries/projects/project-papers';
import { projectStaffQuery } from '../../src/queries/projects/project-staff';

const PREFIX = 'PBX/';
const PER_COMPANY: Record<number, number> = { 1: 4000, 2: 2000, 3: 2000, 4: 2000 };
const VERBOSE = process.argv.includes('--plans');

type Migrator = Parameters<Parameters<typeof asMigrator>[0]>[0];
type Tx = Parameters<Parameters<Migrator['begin']>[1]>[0];

async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`create temp table gone on commit drop as
        select id, account_id, sales_order_id from projects where project_no like ${`${PREFIX}%`}`;
      for (const table of [
        'cmc_register',
        'document_intakes',
        'document_requests',
        'qc_inspections',
        'schedule_slots',
        'subsidy_gates',
        'subsidy_applications',
        'project_assignments',
        'project_milestones',
      ]) {
        await tx`delete from ${tx(table)} where project_id in (select id from gone)`;
      }
      await tx`delete from documents where account_id in (select account_id from gone)`;
      await tx`delete from dispatches where sales_order_id in (select sales_order_id from gone)`;
      await tx`delete from projects where id in (select id from gone)`;
      await tx`delete from sales_orders where id in (select sales_order_id from gone)`;
      await tx`delete from customer_sites where account_id in (select account_id from gone)`;
      await tx`delete from accounts where id in (select account_id from gone)`;
      await tx`delete from checklists where version = 9500`;
      await tx`delete from user_entity_roles where user_id in
                 (select id from principals where display_name like 'PBX person %')`;
      await tx`delete from principals where display_name like 'PBX person %'`;
    }),
  );
}

async function fill(tx: Tx, engineer: string, manager: string): Promise<void> {
  await tx`set local session_replication_role = replica`;
  await tx`insert into principals (id, kind, display_name)
    select app.uuid_v7(), 'user', 'PBX person ' || lpad(g::text, 3, '0') from generate_series(1, 200) g`;
  await tx`insert into user_entity_roles (id, user_id, entity_id, role_id)
    select app.uuid_v7(), p.id, 1 + (right(p.display_name, 3)::int % 4),
           (select id from roles where key = 'field_engineer')
      from principals p where p.display_name like 'PBX person %'`;
  await tx`create temp table plan on commit drop as
    select app.uuid_v7() as id, app.uuid_v7() as account_id, app.uuid_v7() as site_id,
           app.uuid_v7() as order_id, app.uuid_v7() as application_id, c.entity_id, g,
           case when (g / 3) % 5 < 2 then 'surya_ghar' else 'standard' end as flow,
           case when g % 20 = 0 then 'on_hold' when g % 20 = 1 then 'cancelled'
                when g % 20 in (2, 3) then 'completed' else 'active' end as state,
           (abs(hashtext((c.entity_id * 100000 + g)::text)) % 5)::int as done,
           (array['survey', 'load_enhancement', 'portal_registration', 'feasibility', 'agreement',
                  'material', 'installation', 'qc', 'net_metering', 'dbt_tracking'])
             [1 + abs(hashtext((g * 7 + c.entity_id)::text)) % 10] as stage
      from (select key::smallint as entity_id, value::int as n
              from jsonb_each_text(${JSON.stringify(PER_COMPANY)}::text::jsonb)) c, generate_series(1, c.n) g`;
  await tx`insert into accounts (id, type, name, created_by)
    select account_id, 'farm', 'Plan customer ' || md5(id::text), ${manager}::uuid from plan`;
  await tx`insert into customer_sites (id, account_id, type, village, created_by)
    select site_id, account_id, 'borewell', 'Plan village ' || left(md5(account_id::text), 5), ${manager}::uuid
      from plan`;
  await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
      place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total, round_off,
      grand_total, confirmed_at, confirmed_by, created_by)
    select order_id, entity_id, ${PREFIX} || 'SO/' || g, '2098-99', account_id, 'farm', ${tierId('dealer')},
           '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(), ${manager}::uuid, ${manager}::uuid from plan`;
  await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id, segment,
      scheme, flow, state, hold_reason, cancel_reason, owner_id, created_by, created_at, state_changed_at, updated_at)
    select id, entity_id, ${PREFIX} || 'PRJ/' || g, '2098-99', order_id, account_id, site_id,
           case flow when 'surya_ghar' then 'residential_rooftop' else 'farmer_pumps' end,
           case flow when 'surya_ghar' then 'pm_surya_ghar' else 'none' end, flow, state,
           case when state = 'on_hold' then 'plan' end, case when state = 'cancelled' then 'plan' end,
           case when g % 3 = 0 then ${manager}::uuid
                else (select w.id from principals w
                       where w.display_name = 'PBX person ' || lpad((1 + g % 200)::text, 3, '0')) end,
           ${manager}::uuid, now() - interval '60 days', now() - interval '60 days',
           now() - make_interval(mins => g)
      from plan`;
  await tx`insert into project_milestones (id, entity_id, project_id, position, key, state, done_at, done_by)
    select app.uuid_v7(), p.entity_id, p.id, s.pos, s.key,
           case when s.pos <= p.done or p.state = 'completed' then 'done' else 'open' end,
           case when s.pos <= p.done or p.state = 'completed'
                then now() - make_interval(days => (p.g % 12)) end,
           case when s.pos <= p.done or p.state = 'completed' then ${manager}::uuid end
      from plan p
      cross join (values (1, 'survey'), (2, 'dispatch'), (3, 'install'), (4, 'commission'), (5, 'handover'))
            as s(pos, key)
     where p.flow = 'standard'`;
  await tx`insert into subsidy_applications (id, entity_id, project_id, state, state_changed_at, cancel_reason,
      sanctioned_load_kw, sanctioned_load_locked_at, subsidy_credited_on, created_by)
    select application_id, entity_id, id, case state when 'active' then stage when 'on_hold' then stage else state end,
           now() - make_interval(days => g % 40), case when state = 'cancelled' then 'plan' end,
           case when state = 'completed' then 5 end, case when state = 'completed' then now() end,
           case when state = 'completed' then '2026-06-01'::date end, ${manager}::uuid
      from plan where flow = 'surya_ghar'`;
  await tx`insert into subsidy_gates (id, entity_id, application_id, project_id, gate, position, state,
      submitted_at, submitted_by, decided_at, decided_by, rejection_reason)
    select app.uuid_v7(), p.entity_id, p.application_id, p.id, k.gate, k.pos, m.state,
           case when m.state <> 'pending' then now() - interval '9 days' end,
           case when m.state <> 'pending' then ${manager}::uuid end,
           case when m.state = 'rejected' then now() - interval '2 days' end,
           case when m.state = 'rejected' then ${engineer}::uuid end,
           case when m.state = 'rejected' then 'plan' end
      from plan p
      cross join (values (1, 'portal_registration'), (2, 'feasibility'), (3, 'net_metering')) as k(pos, gate)
      cross join lateral (select case when k.gate = p.stage
                                      then (array['pending', 'submitted', 'rejected'])[1 + p.g % 3]
                                      else 'pending' end as state) m
     where p.flow = 'surya_ghar'`;
  await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
    select app.uuid_v7(), p.entity_id, p.id, w.id, ${manager}::uuid
      from plan p join principals w
        on w.display_name in ('PBX person ' || lpad((1 + (p.g * 7) % 200)::text, 3, '0'),
                              'PBX person ' || lpad((1 + (p.g * 13) % 200)::text, 3, '0'))
    on conflict do nothing`;
  await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
    select app.uuid_v7(), entity_id, id, ${engineer}::uuid, ${manager}::uuid from plan
     where entity_id = 1 and state = 'active' order by g limit 12`;
  // Three visits a project: one long done, one of the step it stands at, one to come for some.
  await tx`insert into schedule_slots (id, entity_id, project_id, milestone_id, subsidy_stage, engineer_id,
      starts_at, ends_at, state, confirmed_at, confirmed_by, done_at, done_by, proposed_by, created_by)
    select app.uuid_v7(), p.entity_id, p.id, m.id, case when m.id is null then 'survey' end,
           (select w.id from principals w where w.display_name = 'PBX person ' || lpad((1 + p.g % 200)::text, 3, '0')),
           v.at, v.at + interval '2 hours', v.state,
           case when v.state <> 'proposed' then now() end, case when v.state <> 'proposed' then ${manager}::uuid end,
           case when v.state = 'done' then now() end, case when v.state = 'done' then ${manager}::uuid end,
           ${manager}::uuid, ${manager}::uuid
      from plan p
      left join lateral (select x.id from project_milestones x where x.project_id = p.id
                          order by x.state = 'done', x.position limit 1) m on true
      cross join lateral (values (now() - interval '20 days', 'done'),
                                 (now() + make_interval(days => 1 + p.g % 9),
                                  case when p.g % 2 = 0 then 'confirmed' else 'proposed' end),
                                 (now() - interval '3 days', 'confirmed')) as v(at, state)
     where v.at < now() or p.g % 3 = 0`;
  await tx`insert into checklists (id, entity_id, segment, step_key, version, items_json, published_by)
    select app.uuid_v7(), e.id, 'farmer_pumps', k.key, 9500,
           '[{"key": "earthing", "label": "Earthing done", "kind": "yes_no"}]'::jsonb, ${manager}::uuid
      from entities e cross join (values ('install'), ('commission')) as k(key)`;
  await tx`insert into qc_inspections (id, entity_id, project_id, milestone_id, checklist_id, answers_json,
      state, submitted_at, submitted_by, decided_at, decided_by, reject_reason)
    select app.uuid_v7(), m.entity_id, m.project_id, m.id, c.id, '[]'::jsonb, s.state, now() - interval '3 days',
           ${engineer}::uuid, case when s.state <> 'submitted' then now() end,
           case when s.state <> 'submitted' then ${manager}::uuid end,
           case when s.state = 'rejected' then 'plan' end
      from plan p
      join project_milestones m on m.project_id = p.id and m.key in ('install', 'commission')
      join checklists c on c.entity_id = m.entity_id and c.step_key = m.key and c.version = 9500
      cross join lateral (select case when m.state = 'done' then 'signed_off'
                                      when p.g % 4 = 0 then 'submitted'
                                      when p.g % 4 = 1 then 'rejected' end as state) s
     where s.state is not null`;
  // Three papers a project: two of the survey for the project, one of the customer alone.
  await tx`insert into documents (id, entity_id, account_id, project_id, requirement_key, kind, file_id,
      sensitive, filed_by_kind, filed_by)
    select app.uuid_v7(), p.entity_id, p.account_id, case when k.own then p.id end, k.req, k.kind,
           app.uuid_v7(), false, 'person', ${manager}::uuid
      from plan p cross join (values (true, 'electricity_bill', 'electricity_bill'),
                                     (true, 'site_photos', 'site_photo'),
                                     (false, 'agreement', 'agreement')) as k(own, req, kind)
     where p.g % 7 <> 0`;
  await tx`insert into document_requests (id, entity_id, project_id, account_id, step_key, requirement_keys,
      requested_on, requested_by, send_outcome, sent_at)
    select app.uuid_v7(), p.entity_id, p.id, p.account_id, 'survey', array['identity_proof'],
           (now() at time zone 'Asia/Kolkata')::date - d.n, ${manager}::uuid, 'no_consent', now()
      from plan p cross join generate_series(0, 2) as d(n) where p.g % 4 = 0`;
  await tx`insert into document_intakes (id, entity_id, request_id, project_id, account_id, thread_id, message_id,
      source_file_id, state, sender_is_customer, masked_file_id, classified_at, created_by)
    select app.uuid_v7(), p.entity_id, app.uuid_v7(), p.id, p.account_id, app.uuid_v7(), app.uuid_v7(),
           app.uuid_v7(), 'masked', true, app.uuid_v7(), now(), ${manager}::uuid
      from plan p where p.g % 10 = 5`;
  await tx`insert into dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id, state,
      departed_at, consignment_value, created_by)
    select app.uuid_v7(), p.entity_id, 5000000 + p.g, 'delivery', p.order_id, app.uuid_v7(),
           s.state, case when s.state = 'in_transit' then now() end,
           case when s.state <> 'draft' then 1 end, ${manager}::uuid
      from plan p cross join lateral (select (array['draft', 'ready', 'in_transit'])[1 + p.g % 3] as state) s
     where p.g % 5 <> 4`;
  await tx`insert into cmc_register (id, entity_id, project_id, starts_on, ends_on, term_years, state, created_by)
    select app.uuid_v7(), p.entity_id, p.id, '2022-01-01', '2027-01-01'::date + p.g % 300, 5,
           (array['active', 'due', 'expired'])[1 + p.g % 3], ${manager}::uuid
      from plan p where p.flow = 'surya_ghar' and p.state = 'completed'`;
}

const TABLES = [
  'accounts',
  'customer_sites',
  'projects',
  'project_milestones',
  'project_assignments',
  'sales_orders',
  'subsidy_applications',
  'subsidy_gates',
  'schedule_slots',
  'qc_inspections',
  'documents',
  'document_requests',
  'document_intakes',
  'dispatches',
  'cmc_register',
];

type Ctx = RequestContext;

/** The plan of the third run, whole with `--plans`, else its time and its buffers. */
async function explain(label: string, who: Principal, query: (ctx: Ctx) => SQL | Promise<SQL>) {
  await asPrincipal(who, async (ctx) => {
    const q = await query(ctx);
    let lines: string[] = [];
    for (let run = 0; run < 3; run += 1) {
      const rows = (await ctx.tx.execute(
        sql`explain (analyze, buffers, costs off) ${q}`,
      )) as unknown as Record<string, string>[];
      lines = rows.map((r) => String(Object.values(r)[0]));
    }
    const shown = VERBOSE
      ? lines
      : lines.filter((l) => /^(Planning Time|Execution Time)|^\S.*actual/.test(l));
    process.stdout.write(`\n=== ${label} ===\n${shown.join('\n')}\n`);
  });
}

/** The whole read as a page runs it, the third run. */
async function time(label: string, who: Principal, read: (ctx: Ctx) => Promise<unknown>) {
  await asPrincipal(who, async (ctx) => {
    let ms = 0;
    for (let run = 0; run < 3; run += 1) {
      const start = performance.now();
      await read(ctx);
      ms = performance.now() - start;
    }
    process.stdout.write(`whole read, ${label}: ${ms.toFixed(0)} ms\n`);
  });
}

const uuids = (rows: readonly string[]) => `{${rows.join(',')}}`;

async function main(): Promise<void> {
  await prepareDatabase();
  const engineer = await createTestPrincipal('field_engineer', [1]);
  const manager = await createTestPrincipal('project_manager', [1]);
  const executive = await createTestPrincipal('executive', [...ALL_ENTITY_IDS]);
  await remove();
  await asMigrator((m) => m.begin((tx) => fill(tx, engineer.id, manager.id)));
  await asMigrator(async (m) => {
    for (const table of TABLES) await m.unsafe(`vacuum analyze ${table}`);
    for (const table of TABLES) {
      const [row] = await m<{ n: number }[]>`select count(*)::int as n from ${m(table)}`;
      process.stdout.write(`${table} ${String(row?.n)}, `);
    }
  });
  const [sample] = await asMigrator(
    (m) => m<{ id: string; account_id: string; village: string }[]>`
      select p.id, p.account_id, s.village from projects p join customer_sites s on s.id = p.site_id
       where p.project_no like ${`${PREFIX}%`} and p.entity_id = 1 and p.state = 'active'
       order by p.id limit 1`,
  );
  if (!sample) throw new Error('no project');
  const one: ProjectScope = { entityIds: [1] };
  const four: ProjectScope = { entityIds: ALL_ENTITY_IDS };

  await explain('the facts, an Executive over four companies', executive, () =>
    projectFactsQuery(four, executive.id),
  );
  await explain('the facts, a Project Manager of company 1', manager, () =>
    projectFactsQuery(one, manager.id),
  );
  await explain('the facts, a Field Engineer’s own', engineer, async (ctx) =>
    projectFactsQuery({ ...one, only: await ownProjectIds(ctx, 1) }, engineer.id),
  );
  await explain('the facts, found by a village', executive, () =>
    projectFactsQuery({ ...four, q: sample.village }, executive.id),
  );
  await explain('the facts of one project (the band)', manager, () =>
    projectFactsQuery({ ...one, projectId: sample.id }, manager.id),
  );
  await explain('the ids of a Field Engineer’s own projects', engineer, (ctx) =>
    ownProjectIdsQuery(ctx, 1).getSQL(),
  );
  const active = await asMigrator(
    (m) => m<{ id: string }[]>`select id::text from projects where state = 'active'`,
  );
  const ids = uuids(active.map((r) => r.id));
  await explain(
    `app.projects_missing_documents() of ${String(active.length)} projects`,
    executive,
    () => sql`select * from app.projects_missing_documents(${ids}::uuid[])`,
  );
  await explain(
    `app.projects_goods() of ${String(active.length)} projects`,
    executive,
    () => sql`select * from app.projects_goods(${ids}::uuid[])`,
  );
  await explain(
    'the customers of a page (app.project_customers)',
    engineer,
    () =>
      sql`select * from app.project_customers(${uuids(active.slice(0, 50).map((r) => r.id))}::uuid[])`,
  );
  await explain('Finished, a page, four companies', executive, () =>
    finishedProjectsQuery(four, undefined, 50),
  );
  await explain('Finished, its count', executive, () => finishedCountQuery(four));
  await explain('the people of the filter', executive, () => boardPeopleQuery(four));
  await explain('People on the project', manager, () =>
    projectStaffQuery({ entityId: 1, projectId: sample.id, day: '2026-12-24' }),
  );
  await explain('a project’s filed papers', manager, (ctx) =>
    filedPapersQuery(ctx, {
      id: sample.id,
      entityId: 1,
      accountId: sample.account_id,
    }).getSQL(),
  );
  await explain(
    'the search by village alone',
    executive,
    () => sql`select * from app.project_search_ids(${sample.village}::text, 0.4, 200)`,
  );

  process.stdout.write('\n');
  await time('Needs attention, an Executive over four companies', executive, (ctx) =>
    readProjectBoard(ctx, { view: 'attention' }),
  );
  await time('Going on, an Executive over four companies', executive, (ctx) =>
    readProjectBoard(ctx, { view: 'going' }),
  );
  await time('Needs attention, a Project Manager of company 1', manager, (ctx) =>
    readProjectBoard(ctx, { view: 'attention' }),
  );
  await time('Needs attention, a Field Engineer', engineer, (ctx) =>
    readProjectBoard(ctx, { view: 'attention' }),
  );
  await time('Needs attention, searched by village', executive, (ctx) =>
    readProjectBoard(ctx, { view: 'attention', q: sample.village }),
  );
  await time('Finished', executive, (ctx) => listFinishedProjects(ctx, {}));
  await time('Maintenance contracts', executive, (ctx) => listContracts(ctx, {}));
  await time('the band of a project', manager, (ctx) =>
    readProjectWait(ctx, { entityId: 1, projectId: sample.id }),
  );
  await time('the papers of a project', manager, (ctx) =>
    readProjectPapers(ctx, { entityId: 1, projectId: sample.id }),
  );
  if (!process.argv.includes('--keep')) await remove();
  await closeDb();
}

await main();
