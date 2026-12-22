// F5 notice plans (docs/runs/phase4/f5-uploads-push.md point 6):
// `pnpm --filter @shakti/domain exec tsx tests/spike/f5-notices-explain.ts`. Fills the local
// database with 20,000 made-up phones (names under `F5X `) spread over the seeded people, a
// quarter of them live with an alert token, the rest signed out; then prints
// `EXPLAIN (ANALYZE, BUFFERS)` of the bodies of `app.notice_phone_targets()` (five people's live
// phones), `app.forget_phone_push_tokens()` (three gone tokens, rolled back) and of the three
// recipients' definers (`app.notice_visit_people()`, `app.notice_qc_submitter()` and
// `app.notice_dispatch_project_people()`), each as its owner runs it. Rows are written with the
// triggers off. Removes what it made at the end. Local database only (prepareDatabase refuses any
// other host). Not part of CI.
import { asMigrator, closeDb, prepareDatabase } from '@shakti/db/testing';

const PREFIX = 'F5X ';
const PHONES = 20_000;

function print(label: string, rows: Record<string, string>[]): void {
  process.stdout.write(`\n=== ${label} ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`);
}

async function remove(): Promise<void> {
  await asMigrator((m) => m`delete from mobile_devices where name like ${`${PREFIX}%`}`);
}

async function seed(): Promise<void> {
  await remove();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`
        insert into mobile_devices (id, user_id, device_id, platform, name, app_version,
                                    refresh_token_hash, refresh_family_id, refresh_expires_at,
                                    signed_in_at, push_token, revoked_at, revoked_reason)
        select app.uuid_v7(), u.id, gen_random_uuid(), 'android', ${PREFIX} || g, '1.0.0',
               md5('f5x-a' || g) || md5('f5x-b' || g), gen_random_uuid(),
               now() + interval '30 days', now() - interval '1 minute' * g,
               case when g % 4 = 0 then 'f5x-token-' || g end,
               case when g % 4 = 0 then null else now() end,
               case when g % 4 = 0 then null else 'signed_out' end
          from generate_series(1, ${PHONES}::int) g
          join lateral (select id from users order by id offset (g % (select count(*) from users)) limit 1) u
            on true`;
    }),
  );
  await asMigrator((m) => m`analyze mobile_devices`);
}

async function explainAsOwner(label: string, query: string, rollback = false): Promise<void> {
  let rows: Record<string, string>[] = [];
  await asMigrator((m) =>
    m
      .begin(async (tx) => {
        rows = await tx.unsafe(`explain (analyze, buffers) ${query}`);
        if (rollback) throw new Error('rolled back');
      })
      .catch((error: unknown) => {
        if (!(error instanceof Error) || error.message !== 'rolled back') throw error;
      }),
  );
  print(label, rows);
}

await prepareDatabase();
try {
  await seed();
  const people = await asMigrator(
    (m) => m<{ user_id: string }[]>`
      select distinct user_id from mobile_devices where name like ${`${PREFIX}%`}
        and push_token is not null limit 5`,
  );
  const list = people.map((p) => `'${p.user_id}'`).join(', ');
  await explainAsOwner(
    "app.notice_phone_targets(): five people's live phones with a token in company 1",
    `
      select d.user_id, d.push_token
        from public.mobile_devices d
       where d.user_id = any (array[${list}]::uuid[])
         and d.revoked_at is null
         and d.refresh_expires_at > now()
         and d.push_token is not null
         and app.notice_recipient_ok(d.user_id, 1::smallint)
       order by d.user_id, d.signed_in_at, d.id`,
  );
  await explainAsOwner(
    'app.forget_phone_push_tokens(): three tokens FCM answered gone, in company 1 (rolled back)',
    `
      update public.mobile_devices d
         set push_token = null
       where d.push_token = any (array['f5x-token-4', 'f5x-token-8', 'f5x-token-12'])
         and exists (select 1 from public.user_entity_roles uer
                      where uer.user_id = d.user_id and uer.entity_id = 1)`,
    true,
  );
  const [slot] = await asMigrator(
    (m) => m<{ id: string }[]>`select id from schedule_slots where entity_id = 1 limit 1`,
  );
  await explainAsOwner(
    "app.notice_visit_people(): a visit's engineer or crew",
    `
      select w.uid, s.project_id, s.state, s.starts_at
        from public.schedule_slots s
        join lateral (
          select s.engineer_id as uid where s.engineer_id is not null
          union
          select cm.person_id from public.crew_members cm
           where cm.crew_id = s.crew_id and cm.entity_id = s.entity_id) w on true
       where s.id = '${slot?.id ?? '00000000-0000-0000-0000-000000000000'}'
         and s.entity_id = 1
         and app.notice_recipient_ok(w.uid, 1::smallint)
       order by w.uid`,
  );
  const [inspection] = await asMigrator(
    (m) => m<{ id: string }[]>`select id from qc_inspections limit 1`,
  );
  await explainAsOwner(
    'app.notice_qc_submitter(): who submitted a turned-down check',
    `
      select q.submitted_by, q.project_id
        from public.qc_inspections q
       where q.id = '${inspection?.id ?? '00000000-0000-0000-0000-000000000000'}'
         and q.entity_id = 1
         and q.state = 'rejected'
         and exists (select 1 from public.project_assignments pa
                      where pa.project_id = q.project_id and pa.person_id = q.submitted_by)
         and app.notice_recipient_ok(q.submitted_by, 1::smallint)`,
  );
  const [dispatch] = await asMigrator(
    (m) => m<{ id: string }[]>`select id from dispatches where kind = 'delivery' limit 1`,
  );
  await explainAsOwner(
    "app.notice_dispatch_project_people(): the people on a delivery's project",
    `
      select pa.person_id, p.id
        from public.dispatches d
        join public.projects p
          on p.sales_order_id = d.sales_order_id and p.entity_id = d.entity_id
        join public.project_assignments pa on pa.project_id = p.id
       where d.id = '${dispatch?.id ?? '00000000-0000-0000-0000-000000000000'}'
         and d.entity_id = 1
         and d.kind = 'delivery'
         and app.notice_recipient_ok(pa.person_id, 1::smallint)
       order by pa.person_id`,
  );
} finally {
  await remove();
  await closeDb();
}
