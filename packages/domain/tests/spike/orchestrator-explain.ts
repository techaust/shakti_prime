// The Project Orchestrator's plans (AG2, docs/03-roadmap-appendix/phase6.md §5, the run file's
// point 14): `pnpm --filter @shakti/domain exec tsx tests/spike/orchestrator-explain.ts`. Fills the
// local database with 2,000 made-up projects in progress of company 1 (numbers under `ORX/`), each
// with five steps (a third with the first done), 3,000 visits, 2,000 document requests, 4,000 alerts
// of late steps and 6,000 of the Orchestrator's suggestions (a third still waiting); then prints
// `EXPLAIN (ANALYZE, BUFFERS)` under row security, as the Orchestrator, of the scan's list of
// projects, J5's queue, one project's candidate reads (its steps, its visits, its open suggestions,
// its missing documents, its step's latest alert, its requests), and, as a Project Manager and as
// the person told, of the alerts read. Rows are written with the triggers off. Removes what it made
// at the end. Local database only (prepareDatabase refuses any other host). Not part of CI.
import { AGENT_PRINCIPAL_IDS } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
  principalFor,
  tierId,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { scheduleQueueQuery } from '../../src/queries/projects/schedule-board';

const PREFIX = 'ORX/';
const PROJECTS = 2_000;

function print(label: string, rows: Record<string, string>[]): void {
  process.stdout.write(`\n=== ${label} ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`);
}

async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const projects = tx`select id from projects where project_no like ${`${PREFIX}%`}`;
      await tx`delete from agent_actions where run_id = '01990000-0000-7000-8000-00000000e0e0'`;
      await tx`delete from agent_runs where id = '01990000-0000-7000-8000-00000000e0e0'`;
      await tx`delete from project_sla_alerts where project_id in (${projects})`;
      await tx`delete from document_requests where project_id in (${projects})`;
      await tx`delete from schedule_slots where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from projects where project_no like ${`${PREFIX}%`}`;
      await tx`delete from sales_orders where so_no like ${`${PREFIX}%`}`;
    }),
  );
}

async function seed(owner: string): Promise<void> {
  await remove();
  const agent = AGENT_PRINCIPAL_IDS['agent:orchestrator'];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const [account] = await tx<{ id: string }[]>`select id from accounts limit 1`;
      if (account === undefined) throw new Error('no customer to hang the projects on');
      await tx`
        insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                                  place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                                  tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
        select app.uuid_v7(), 1, ${PREFIX} || 'SO/' || g, '2098-99', ${account.id}, 'farm',
               ${tierId('retail')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(), ${owner}, ${owner}
          from generate_series(1, ${PROJECTS}::int) g`;
      await tx`
        insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                              scheme, flow, owner_id, created_at, updated_at, state_changed_at, created_by)
        select app.uuid_v7(), 1, replace(so.so_no, '/SO/', '/PRJ/'), '2098-99', so.id, so.account_id,
               'farmer_pumps', 'none', 'standard', ${owner},
               now() - interval '1 hour' * (row_number() over ()), now() - interval '1 minute' * (row_number() over ()),
               now() - interval '1 hour' * (row_number() over ()), ${owner}
          from sales_orders so where so.so_no like ${`${PREFIX}%`}`;
      await tx`
        insert into project_milestones (id, entity_id, project_id, position, key, state, done_at, done_by)
        select app.uuid_v7(), 1, p.id, k.position, k.key,
               case when k.position = 1 and p.created_at < now() - interval '700 hours' then 'done' else 'open' end,
               case when k.position = 1 and p.created_at < now() - interval '700 hours' then now() end,
               case when k.position = 1 and p.created_at < now() - interval '700 hours' then ${owner}::uuid end
          from projects p
          cross join (values (1, 'survey'), (2, 'dispatch'), (3, 'install'), (4, 'commission'), (5, 'handover'))
                     k(position, key)
         where p.project_no like ${`${PREFIX}%`}`;
      await tx`
        insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at,
                                    ends_at, state, confirmed_at, confirmed_by, proposed_by, created_by)
        select app.uuid_v7(), 1, m.project_id, m.id, ${owner},
               now() + interval '1 hour' * g, now() + interval '1 hour' * g + interval '2 hours',
               case when g % 2 = 0 then 'confirmed' else 'proposed' end,
               case when g % 2 = 0 then now() end, case when g % 2 = 0 then ${owner}::uuid end,
               ${owner}, ${owner}
          from (select pm.id, pm.project_id, row_number() over () as g from project_milestones pm
                  join projects p on p.id = pm.project_id
                 where p.project_no like ${`${PREFIX}%`} and pm.position in (1, 2)) m
         where m.g <= 3000`;
      await tx`
        insert into document_requests (id, entity_id, project_id, account_id, step_key, requirement_keys,
                                       requested_on, requested_at, requested_by)
        select app.uuid_v7(), 1, p.id, p.account_id, 'survey', array['electricity_bill'],
               (now() - interval '5 days')::date, now() - interval '5 days', ${owner}
          from projects p where p.project_no like ${`${PREFIX}%`}`;
      await tx`
        insert into project_sla_alerts (id, entity_id, project_id, milestone_id, recipient_id, days_late,
                                        created_at, created_by)
        select app.uuid_v7(), 1, m.project_id, m.id, ${owner}, 1 + r, now() - interval '3 days' * r, ${agent}
          from project_milestones m join projects p on p.id = m.project_id
          cross join generate_series(0, 1) r
         where p.project_no like ${`${PREFIX}%`} and m.position = 1`;
      await tx`
        insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome, request_id)
        values ('01990000-0000-7000-8000-00000000e0e0', 1, 'agent:orchestrator', ${agent},
                'project_orchestration', 'projects.sla.alert', 'proposed', 'orchestrator-explain')`;
      await tx`
        insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy, state, created_by)
        select app.uuid_v7(), 1, '01990000-0000-7000-8000-00000000e0e0', 'agent:orchestrator', t.type,
               jsonb_build_object('entityId', 1, 'projectId', p.id::text, 'milestoneId', p.id::text,
                                  'stepKey', 'survey'),
               case when (row_number() over ()) % 3 = 0 then 'needs_approval' else 'shadow' end,
               case when (row_number() over ()) % 3 = 0 then 'proposed' else 'shadowed' end,
               ${agent}
          from projects p
          cross join (values ('projects.slot.propose'), ('documents.request.create'), ('projects.sla.alert')) t(type)
         where p.project_no like ${`${PREFIX}%`}`;
    }),
  );
  await asMigrator(
    (m) =>
      m`analyze projects, project_milestones, schedule_slots, document_requests, project_sla_alerts, agent_actions`,
  );
}

async function explainAs(
  principal: Parameters<typeof asPrincipal>[0],
  label: string,
  query: SQL,
): Promise<void> {
  const rows = await asPrincipal(principal, async ({ tx }) =>
    tx.execute(sql`explain (analyze, buffers) ${query}`),
  );
  print(label, rows as unknown as Record<string, string>[]);
}

async function explainAsOwner(label: string, query: string): Promise<void> {
  const rows = await asMigrator((m) =>
    m.begin(async (tx) => tx.unsafe(`explain (analyze, buffers) ${query}`)),
  );
  print(label, rows);
}

await prepareDatabase();
const manager = await createTestPrincipal('project_manager', [1]);
const orchestrator = principalFor('agent:orchestrator', [1], {
  id: AGENT_PRINCIPAL_IDS['agent:orchestrator'],
});
try {
  await seed(manager.id);
  const [sample] = await asMigrator(
    (m) => m<{ project: string; step: string }[]>`
      select p.id::text as project, m.id::text as step from projects p
        join project_milestones m on m.project_id = p.id and m.position = 1
       where p.project_no = ${`${PREFIX}PRJ/1000`}`,
  );
  const project = sample?.project ?? '';
  const step = sample?.step ?? '';
  await explainAs(
    orchestrator,
    'The scan: the company’s projects in progress, longest unchanged first (200)',
    sql`select id from projects where entity_id = 1 and state = 'active'
         order by updated_at, id limit 200`,
  );
  await explainAs(orchestrator, 'J5’s queue as the Orchestrator', scheduleQueueQuery(1));
  await explainAs(
    orchestrator,
    'A project’s steps',
    sql`select id, key, title, position, state, done_at from project_milestones
         where project_id = ${project} order by position`,
  );
  await explainAs(
    orchestrator,
    'A project’s visits not cancelled',
    sql`select milestone_id, state, starts_at from schedule_slots
         where project_id = ${project} and state <> 'cancelled'`,
  );
  await explainAsOwner(
    'app.orchestrator_open_steps(): its suggestions about the project still waiting',
    `select (a.input_json ->> 'projectId')::uuid, a.action_type, a.input_json ->> 'milestoneId',
            a.input_json ->> 'stepKey'
       from public.agent_actions a
      where (a.input_json ->> 'projectId') = any (select unnest('{${project}}'::uuid[])::text)
        and a.state in ('proposed', 'rejected', 'dismissed')
        and (a.state = 'proposed' or a.decided_at > now() - make_interval(days => 7))
        and a.entity_id = 1 and a.agent = 'agent:orchestrator'`,
  );
  await explainAs(
    orchestrator,
    'The step’s latest alert (the repeat days)',
    sql`select created_at from project_sla_alerts where milestone_id = ${step}
         order by created_at desc limit 1`,
  );
  await explainAs(
    orchestrator,
    'The survey’s missing documents (app.project_missing_documents())',
    sql`select k from app.project_missing_documents(${project}::uuid, 'survey') k`,
  );
  await explainAs(
    orchestrator,
    'The project’s latest request per step',
    sql`select step_key, max(requested_at) from document_requests where project_id = ${project}
         group by step_key`,
  );
  await explainAs(
    { ...manager, entityIds: [1] },
    'The alerts read: a Project Manager’s newest 50 of the company',
    sql`select id, project_id, milestone_id, days_late from project_sla_alerts
         where entity_id = 1 order by created_at desc limit 50`,
  );
  await explainAs(
    { ...manager, entityIds: [1] },
    'The alerts read: one alert as its notice reads it',
    sql`select dismissed_at is null from project_sla_alerts
         where id = (select id from project_sla_alerts where milestone_id = ${step} limit 1)
           and entity_id = 1`,
  );
} finally {
  await remove();
  await closeDb();
}
