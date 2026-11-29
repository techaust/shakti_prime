// Visit booking plans (J9, docs/03-roadmap-appendix/phase4.md §8.2):
// `pnpm --filter @shakti/domain exec tsx tests/spike/visits-explain.ts`. Fills the local database
// with 400 made-up projects of company 1 (numbers under `VSX/`), 40,000 visits from 91 days ago,
// one every 157 minutes (a third of them confirmed, a few tomorrow in India), a reminder recorded
// for each confirmed visit already past, and 3,000 made-up chats with 9,000 offered times (300 of
// them with ten offers each, 27,000 more); then prints
// `EXPLAIN (ANALYZE, BUFFERS)` of the reminder's list (`app.visit_reminders_due()`'s body, as its
// owner runs it), of a chat's open offer as the Concierge's run reads it, and of the chat's offers
// as an Executive's conversation reads them under the policies. Rows are written with the
// triggers off (the chats are ids only). Removes what it made at the end. Local database only
// (prepareDatabase refuses any other host). Not part of CI.
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
  tierId,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { listThreadVisitOffers } from '../../src/queries/projects/visit-offers';

const PREFIX = 'VSX/';
const PROJECTS = 400;
const THREADS = 3_000;

function print(label: string, rows: Record<string, string>[]): void {
  process.stdout.write(`\n=== ${label} ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`);
}

async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const projects = tx`select id from projects where project_no like ${`${PREFIX}%`}`;
      await tx`delete from visit_offers where project_id in (${projects})`;
      await tx`delete from whatsapp_milestone_sends where subject_id in (${projects})`;
      await tx`delete from schedule_slots where project_id in (${projects})`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`delete from projects where project_no like ${`${PREFIX}%`}`;
      await tx`delete from sales_orders where so_no like ${`${PREFIX}%`}`;
    }),
  );
}

async function seed(owner: string): Promise<void> {
  await remove();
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
                              scheme, flow, owner_id, created_by)
        select app.uuid_v7(), 1, replace(so.so_no, '/SO/', '/PRJ/'), '2098-99', so.id, so.account_id,
               'farmer_pumps', 'none', 'standard', ${owner}, ${owner}
          from sales_orders so where so.so_no like ${`${PREFIX}%`}`;
      await tx`
        insert into project_milestones (id, entity_id, project_id, position, key)
        select app.uuid_v7(), 1, p.id, 1, 'survey' from projects p where p.project_no like ${`${PREFIX}%`}`;
      // About 100 visits a day over 26 weeks around today, a third confirmed.
      await tx`
        insert into schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, starts_at,
                                    ends_at, state, confirmed_at, confirmed_by, proposed_by, created_by)
        select app.uuid_v7(), 1, m.project_id, m.id, ${owner},
               date_trunc('day', now()) - interval '91 days' + (g * interval '157 minutes'),
               date_trunc('day', now()) - interval '91 days' + (g * interval '157 minutes') + interval '1 hour',
               case when g % 3 = 0 then 'confirmed' else 'proposed' end,
               case when g % 3 = 0 then now() end, case when g % 3 = 0 then ${owner}::uuid end,
               ${owner}, ${owner}
          from generate_series(1, 40000) g
          join lateral (select pm.id, pm.project_id from project_milestones pm
                         join projects p on p.id = pm.project_id
                        where p.project_no = ${PREFIX} || 'PRJ/' || (1 + g % ${PROJECTS}::int)) m on true`;
      await tx`
        insert into whatsapp_milestone_sends (id, entity_id, milestone, subject_kind, subject_id,
                                              occasion, outcome, created_by)
        select app.uuid_v7(), 1, 'visit_reminder', 'project', s.project_id,
               app.visit_milestone_occasion('visit_reminder', s.id, s.starts_at), 'held', ${owner}
          from schedule_slots s join projects p on p.id = s.project_id
         where p.project_no like ${`${PREFIX}%`} and s.state = 'confirmed' and s.starts_at < now()
         limit 20000`;
      await tx`
        insert into visit_offers (id, entity_id, thread_id, project_id, milestone_id, batch_id,
                                  position, engineer_id, starts_at, ends_at, expires_at, created_by,
                                  created_at)
        select app.uuid_v7(), 1, t.thread, m.project_id, m.id, t.thread, k, ${owner},
               now() + interval '1 day' * k, now() + interval '1 day' * k + interval '2 hours',
               now() + interval '2 days', ${owner}, now() - interval '1 minute' * t.g
          from (select g, app.uuid_v7() as thread from generate_series(1, ${THREADS}::int) g) t
          cross join generate_series(1, 3) k
          join lateral (select pm.id, pm.project_id from project_milestones pm
                         join projects p on p.id = pm.project_id
                        where p.project_no = ${PREFIX} || 'PRJ/' || (1 + t.g % ${PROJECTS}::int)) m on true`;
      // Ten offers for each of three hundred chats.
      await tx`
        insert into visit_offers (id, entity_id, thread_id, project_id, milestone_id, batch_id,
                                  position, engineer_id, starts_at, ends_at, expires_at, created_by,
                                  created_at)
        select app.uuid_v7(), o.entity_id, o.thread_id, o.project_id, o.milestone_id, app.uuid_v7(),
               o.position, o.engineer_id, o.starts_at, o.ends_at, o.expires_at, o.created_by,
               o.created_at - interval '1 hour' * r
          from visit_offers o cross join generate_series(1, 9) r
         where o.project_id in (select id from projects where project_no like ${`${PREFIX}%`})
           and o.thread_id in (select distinct thread_id from visit_offers limit 300)`;
    }),
  );
  await asMigrator((m) => m`analyze schedule_slots, visit_offers, whatsapp_milestone_sends`);
}

async function explainAsOwner(label: string, query: string): Promise<void> {
  const rows = await asMigrator((m) =>
    m.begin(async (tx) => tx.unsafe(`explain (analyze, buffers) ${query}`)),
  );
  print(label, rows as unknown as Record<string, string>[]);
}

await prepareDatabase();
const exec = await createTestPrincipal('executive');
try {
  await seed(exec.id);
  // The reminder's list: `app.visit_reminders_due()`'s body for tomorrow in India.
  const day = `(now() at time zone 'Asia/Kolkata')::date + 1`;
  await explainAsOwner(
    "app.visit_reminders_due(): company 1's confirmed visits tomorrow with no reminder",
    `
      select s.id, s.project_id, s.starts_at
        from public.schedule_slots s
        join public.projects p on p.id = s.project_id and p.entity_id = s.entity_id
       where s.entity_id = 1 and s.state = 'confirmed' and p.state = 'active'
         and s.starts_at >= ((${day})::timestamp at time zone 'Asia/Kolkata')
         and s.starts_at < ((${day})::timestamp at time zone 'Asia/Kolkata') + interval '1 day'
         and not exists (select 1 from public.whatsapp_milestone_sends ms
                          where ms.milestone = 'visit_reminder' and ms.subject_kind = 'project'
                            and ms.subject_id = s.project_id
                            and ms.occasion = app.visit_milestone_occasion('visit_reminder', s.id, s.starts_at))
       order by s.starts_at, s.id
       limit 100`,
  );
  const [busiest] = await asMigrator(
    (m) => m<{ thread_id: string }[]>`
      select thread_id from visit_offers group by thread_id order by count(*) desc limit 1`,
  );
  const thread = busiest?.thread_id ?? '';
  await explainAsOwner(
    "The Concierge's run: the chat's newest offer",
    `
      select batch_id from visit_offers
       where thread_id = '${thread}' and entity_id = 1
       order by created_at desc, id desc limit 1`,
  );
  // The conversation's read, under the policies, as an Executive of company 1.
  const plans = await asPrincipal({ ...exec, entityIds: [1] }, async ({ tx }) => {
    const started = performance.now();
    const offers = await listThreadVisitOffers(
      { tx, entityIds: [1] },
      { entityId: 1, threadId: thread },
    );
    const ms = performance.now() - started;
    const plan = (await tx.execute(sql`
      explain (analyze, buffers)
      select distinct o.batch_id, o.created_at from visit_offers o
       where o.thread_id = ${thread} and o.entity_id = 1
       order by o.created_at desc, o.batch_id desc limit 3`)) as unknown as Record<
      string,
      string
    >[];
    return { plan, ms, count: offers.offers.length };
  });
  print("The conversation: a chat's newest three offers, under the policies", plans.plan);
  process.stdout.write(
    `\nlistThreadVisitOffers: ${String(plans.count)} times in ${plans.ms.toFixed(1)} ms\n`,
  );
} finally {
  await remove();
  await closeDb();
}
