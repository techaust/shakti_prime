// The made-up volumes the G4 measures run on (docs/runs/phase4/g4-phase4-exit.md point 6), written
// on the local database with the migrator connection and removed by their own marks: projects
// numbered under `G4M/`, sites in villages named `G4M village …`, people named `G4M person …`.
// The sizes are F2's (`packages/domain/tests/spike/sync-explain.ts`): 20,000 projects of company 1
// and 5,000 of company 2, each on an order of its own with one of 2,000 sites and five steps, 200
// people on two projects each, a confirmed visit of each project's first step a month either side
// of today and a survey of each. Every value is synthetic, never a client figure.
import { asMigrator, tierId } from '@shakti/db/testing';

export const VOLUME_PREFIX = 'G4M/';
const SITES = 2_000;
const PEOPLE = 200;

/** Projects of each company the company-sized set holds. */
export const COMPANY_PROJECTS = { 1: 20_000, 2: 5_000 } as const;

/** Removes every volume row the measures made, from any earlier run too. */
export async function removeVolumes(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const projects = tx`select id from projects where project_no like ${`${VOLUME_PREFIX}%`}`;
      await tx`delete from schedule_slots where project_id in (${projects})`;
      await tx`delete from surveys where project_id in (${projects})`;
      await tx`delete from project_assignments where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from projects where project_no like ${`${VOLUME_PREFIX}%`}`;
      await tx`delete from sales_orders where so_no like ${`${VOLUME_PREFIX}%`}`;
      await tx`delete from principals where display_name like 'G4M person %'`;
      await tx`delete from customer_sites where village like 'G4M village %'`;
      await tx`delete from accounts where name = 'G4M customer'`;
    }),
  );
}

/**
 * The company-sized set: `perCompany` projects of each company named, made by `manager` (a
 * Project Manager's user id), with their steps, people, a visit and a survey each.
 */
export async function seedCompanyVolumes(
  manager: string,
  perCompany: Readonly<Record<number, number>> = COMPANY_PROJECTS,
): Promise<void> {
  await removeVolumes();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const account = (
        await tx<{ id: string }[]>`
        insert into accounts (id, type, name, created_by)
        values (app.uuid_v7(), 'farm', 'G4M customer', ${manager}) returning id`
      )[0]?.id;
      if (account === undefined) throw new Error('no volume customer');
      await tx`
        insert into customer_sites (id, account_id, type, village, created_by)
        select app.uuid_v7(), ${account}, 'borewell', 'G4M village ' || g, ${manager}
          from generate_series(1, ${SITES}::int) g`;
      await tx`
        insert into principals (id, kind, display_name)
        select app.uuid_v7(), 'user', 'G4M person ' || g from generate_series(1, ${PEOPLE}::int) g`;
      for (const [entity, n] of Object.entries(perCompany)) {
        await tx`
          insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                                    place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                                    tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
          select app.uuid_v7(), ${Number(entity)}, ${VOLUME_PREFIX} || 'SO/' || ${entity} || '/' || lpad(g::text, 6, '0'),
                 '2098-99', ${account}, 'farm', ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0,
                 0, 0, now(), ${manager}, ${manager}
            from generate_series(1, ${n}::int) g`;
        await tx`
          insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id, segment,
                                scheme, flow, state, state_changed_at, hold_reason, created_by,
                                created_at, updated_at)
          select app.uuid_v7(), so.entity_id, replace(so.so_no, 'SO/', 'PRJ/'), '2098-99', so.id, so.account_id,
                 (select s.id from customer_sites s where s.village = 'G4M village ' || (1 + g % ${SITES})),
                 'farmer_pumps', 'none', 'standard',
                 case when g % 10 = 0 then 'on_hold' when g % 7 = 0 then 'completed' else 'active' end,
                 now() - make_interval(days => (g % 60)::int),
                 case when g % 10 = 0 then 'plan' end, ${manager},
                 now() - make_interval(days => (g % 90)::int), now() - make_interval(mins => g::int)
            from (select so.*, row_number() over (order by so.so_no) as g
                    from sales_orders so
                   where so.entity_id = ${Number(entity)} and so.so_no like ${`${VOLUME_PREFIX}%`}) so`;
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
         where p.project_no like ${`${VOLUME_PREFIX}%`}`;
      await tx`
        insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        select app.uuid_v7(), p.entity_id, p.id, pe.id, ${manager}
          from (select p.*, row_number() over (order by p.id) as g from projects p
                 where p.project_no like ${`${VOLUME_PREFIX}%`}) p
          join (select id, row_number() over (order by id) - 1 as n from principals
                 where display_name like 'G4M person %') pe
            on pe.n in (p.g % ${PEOPLE}, (p.g * 7) % ${PEOPLE})
        on conflict do nothing`;
      // The made-up people hold no role, so J5's guard is set aside for the set's own visits.
      await tx`set local session_replication_role = replica`;
      await tx`
        insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at,
                                    ends_at, state, proposed_by, confirmed_at, confirmed_by, created_by)
        select app.uuid_v7(), p.entity_id, p.id, m.id, a.person_id,
               now() + make_interval(days => (abs(hashtext(p.id::text)) % 60)::int - 30),
               now() + make_interval(days => (abs(hashtext(p.id::text)) % 60)::int - 30, hours => 2),
               'confirmed', ${manager}, now() - interval '2 days', ${manager}, ${manager}
          from projects p
          join project_milestones m on m.project_id = p.id and m.position = 1
          join lateral (select x.person_id from project_assignments x where x.project_id = p.id
                         order by x.person_id limit 1) a on true
         where p.project_no like ${`${VOLUME_PREFIX}%`}`;
      await tx`
        insert into surveys (id, entity_id, project_id, kind, engineer_id, answers_json, created_by)
        select app.uuid_v7(), p.entity_id, p.id, 'pump', ${manager}, '{"drive": "grid"}'::jsonb,
               ${manager}
          from projects p
         where p.project_no like ${`${VOLUME_PREFIX}%`}`;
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
      'schedule_slots',
      'surveys',
    ]) {
      await m.unsafe(`analyze ${table}`);
    }
  });
}
