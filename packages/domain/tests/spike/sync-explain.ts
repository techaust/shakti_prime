// Field app pull plans (F2, docs/03-roadmap-appendix/phase4.md §7.4):
// `pnpm --filter @shakti/domain exec tsx tests/spike/sync-explain.ts`.
// Fills the local database with 20,000 made-up projects of company 1 and 5,000 of each other
// company (numbers under `SYX/`), each on an order of its own with one of 2,000 sites and five
// steps, 200 made-up people on 40,000 assignments, one Field Engineer on 12 projects of company 1
// and one Project Manager running 200 of them, and 3,000 items, with F3's visit and survey of each
// project; then prints `EXPLAIN (ANALYZE, BUFFERS)` of each
// collection's membership hash and of its changes, from the start and since an hour ago, under
// the policies as each person. Removes what it made at the end. Local database only
// (prepareDatabase refuses any other host). Not part of CI.
import { type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
  tierId,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { SYNC_REGISTRY } from '../../src/sync/collections';
import { changesQuery, membershipQuery } from '../../src/sync/pull';

const PER_COMPANY = { 1: 20_000, 2: 5_000, 3: 5_000, 4: 5_000 } as const;
const PEOPLE = 200;
const SITES = 2_000;
const ITEMS = 3_000;
const PREFIX = 'SYX/';

async function explain(label: string, who: Principal, query: SQL): Promise<void> {
  await asPrincipal(who, async (ctx) => {
    const rows = (await ctx.tx.execute(
      sql`explain (analyze, buffers, costs off) ${query}`,
    )) as unknown as Record<string, string>[];
    process.stdout.write(
      `\n=== ${label} ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`,
    );
  });
}

async function seed(engineer: string, manager: string): Promise<void> {
  await remove();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const account = (
        await tx<{ id: string }[]>`
        insert into accounts (id, type, name, created_by)
        values (app.uuid_v7(), 'farm', 'Sync plan customer', ${manager}) returning id`
      )[0]?.id;
      if (account === undefined) throw new Error('no plan customer');
      await tx`
        insert into customer_sites (id, account_id, type, village, created_by)
        select app.uuid_v7(), ${account}, 'borewell', 'SYX village ' || g, ${manager}
          from generate_series(1, ${SITES}::int) g`;
      await tx`
        insert into principals (id, kind, display_name)
        select app.uuid_v7(), 'user', 'SYX person ' || g from generate_series(1, ${PEOPLE}::int) g`;
      await tx`
        insert into items (id, sku, name, category, hsn, unit, is_active, updated_at)
        select app.uuid_v7(), 'SYX-' || lpad(g::text, 5, '0'), 'SYX item ' || g, 'pump', '8413', 'nos',
               g % 10 <> 0, now() - make_interval(hours => g::int)
          from generate_series(1, ${ITEMS}::int) g`;
      for (const [entity, n] of Object.entries(PER_COMPANY)) {
        await tx`
          insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                                    place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                                    tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
          select app.uuid_v7(), ${Number(entity)}, ${PREFIX} || 'SO/' || lpad(g::text, 6, '0'), '2098-99',
                 ${account}, 'farm', ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0,
                 now(), ${manager}, ${manager}
            from generate_series(1, ${n}::int) g`;
        await tx`
          insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id, segment,
                                scheme, flow, state, state_changed_at, hold_reason, owner_id, created_by,
                                created_at, updated_at)
          select app.uuid_v7(), so.entity_id, replace(so.so_no, 'SO/', 'PRJ/'), '2098-99', so.id, so.account_id,
                 (select s.id from customer_sites s where s.village = 'SYX village ' || (1 + g % ${SITES})),
                 'farmer_pumps', 'none', 'standard',
                 case when g % 10 = 0 then 'on_hold' when g % 7 = 0 then 'completed' else 'active' end,
                 now() - make_interval(days => (g % 60)::int),
                 case when g % 10 = 0 then 'plan' end,
                 case when so.entity_id = 1 and g % 100 = 0 then ${manager}::uuid end, ${manager},
                 now() - make_interval(days => (g % 90)::int), now() - make_interval(mins => g::int)
            from (select so.*, row_number() over (order by so.so_no) as g
                    from sales_orders so where so.entity_id = ${Number(entity)} and so.so_no like ${`${PREFIX}%`}) so`;
      }
      await tx`
        insert into project_milestones (id, entity_id, project_id, position, key, state, done_at, done_by, created_at)
        select app.uuid_v7(), p.entity_id, p.id, s.pos, s.key,
               case when s.pos <= (abs(hashtext(p.id::text)) % 5) then 'done' else 'open' end,
               case when s.pos <= (abs(hashtext(p.id::text)) % 5) then now() - interval '2 days' end,
               case when s.pos <= (abs(hashtext(p.id::text)) % 5) then ${manager}::uuid end,
               p.created_at
          from projects p
          cross join (values (1, 'survey'), (2, 'dispatch'), (3, 'install'), (4, 'commission'), (5, 'handover'))
                as s(pos, key)
         where p.project_no like ${`${PREFIX}%`}`;
      await tx`
        insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        select app.uuid_v7(), p.entity_id, p.id, pe.id, ${manager}
          from (select p.*, row_number() over (order by p.id) as g from projects p
                 where p.project_no like ${`${PREFIX}%`}) p
          join (select id, row_number() over (order by id) - 1 as n from principals
                 where display_name like 'SYX person %') pe
            on pe.n in (p.g % ${PEOPLE}, (p.g * 7) % ${PEOPLE})
        on conflict do nothing`;
      await tx`
        insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        select app.uuid_v7(), p.entity_id, p.id, ${engineer}, ${manager}
          from projects p
         where p.entity_id = 1 and p.project_no like ${`${PREFIX}%`} and p.state = 'active'
         order by p.id
         limit 12`;
      // F3: a confirmed visit of each project's first step, a month either side of today, by one
      // of the people on it, and a survey of each project. The made-up people hold no role, so
      // J5's guard is set aside for the plan's own rows.
      await tx`set local session_replication_role = replica`;
      await tx`
        insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at,
                                    ends_at, state, proposed_by, confirmed_at, confirmed_by, created_by)
        select app.uuid_v7(), p.entity_id, p.id, m.id, a.person_id,
               now() + make_interval(days => (abs(hashtext(p.id::text)) % 60)::int - 30),
               now() + make_interval(days => (abs(hashtext(p.id::text)) % 60)::int - 30, hours => 2),
               'confirmed', ${manager}, now(), ${manager}, ${manager}
          from projects p
          join project_milestones m on m.project_id = p.id and m.position = 1
          join lateral (select x.person_id from project_assignments x where x.project_id = p.id
                         order by x.person_id limit 1) a on true
         where p.project_no like ${`${PREFIX}%`}`;
      await tx`
        insert into surveys (id, entity_id, project_id, kind, engineer_id, answers_json, created_by)
        select app.uuid_v7(), p.entity_id, p.id, 'pump', ${manager}, '{"drive": "grid"}'::jsonb,
               ${manager}
          from projects p
         where p.project_no like ${`${PREFIX}%`}`;
      await tx`set local session_replication_role = origin`;
    }),
  );
  await asMigrator(async (m) => {
    for (const table of [
      'projects',
      'project_milestones',
      'project_assignments',
      'sales_orders',
      'customer_sites',
      'items',
      // F3
      'schedule_slots',
      'surveys',
    ]) {
      await m.unsafe(`analyze ${table}`);
    }
  });
}

async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const projects = tx`select id from projects where project_no like ${`${PREFIX}%`}`;
      // F3's visits and surveys of the plan's projects.
      await tx`delete from schedule_slots where project_id in (${projects})`;
      await tx`delete from surveys where project_id in (${projects})`;
      await tx`delete from project_assignments where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from projects where project_no like ${`${PREFIX}%`}`;
      await tx`delete from sales_orders where so_no like ${`${PREFIX}%`}`;
      await tx`delete from principals where display_name like 'SYX person %'`;
      await tx`delete from customer_sites where village like 'SYX village %'`;
      await tx`delete from accounts where name = 'Sync plan customer'`;
      await tx`delete from items where sku like 'SYX-%'`;
    }),
  );
}

async function main(): Promise<void> {
  await prepareDatabase();
  const engineer = await createTestPrincipal('field_engineer', [1]);
  const manager = await createTestPrincipal('project_manager', [1]);
  const hr = await createTestPrincipal('hr_admin', [1]);
  await seed(engineer.id, manager.id);
  const [counts] = await asMigrator(
    (m) => m<
      { projects: number; milestones: number; assignments: number; sites: number; items: number }[]
    >`
      select (select count(*)::int from projects) as projects,
             (select count(*)::int from project_milestones) as milestones,
             (select count(*)::int from project_assignments) as assignments,
             (select count(*)::int from customer_sites) as sites,
             (select count(*)::int from items) as items`,
  );
  process.stdout.write(`\nrows: ${JSON.stringify(counts)}\n`);
  const hourAgo = Date.now() - 60 * 60 * 1000;
  for (const [label, who] of [
    ['Field Engineer', engineer],
    ['Project Manager', manager],
    // Whoever does not read projects still syncs, and is sent none.
    ['HR Admin', hr],
  ] as const) {
    for (const spec of SYNC_REGISTRY) {
      await explain(
        `${label}, ${spec.collection}: membership`,
        who,
        membershipQuery(spec, new Date(hourAgo)),
      );
      await explain(
        `${label}, ${spec.collection}: a full pull's page`,
        who,
        changesQuery(spec, undefined, undefined, 501),
      );
      await explain(
        `${label}, ${spec.collection}: changes since an hour ago`,
        who,
        changesQuery(spec, hourAgo, undefined, 501),
      );
    }
  }
  await remove();
  await closeDb();
}

await main();
