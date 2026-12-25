// Documents waiting for a person (J7, docs/03-roadmap-appendix/phase4.md §7.5 point 5):
// `pnpm --filter @shakti/domain exec tsx tests/spike/document-queue-explain.ts`.
// Fills the local database with 2,000 made-up projects of company 1 and 500 of company 2 (numbers
// under `DQX/`), an ask each, and ten documents taken in for each project, one in ten waiting for
// a person; one Field Engineer is on 12 projects of company 1. Prints `EXPLAIN (ANALYZE, BUFFERS)`
// of the queue's first and second pages under the policies as a Project Manager and as that
// engineer, of how many wait in each company as an Executive, and of a project's papers for its tab, then removes what it made. Local database only
// (prepareDatabase refuses any other host). Not part of CI. Rows are written with the foreign keys
// set aside (`session_replication_role = replica`): the queue reads no file or chat.
import { type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  prepareDatabase,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import {
  documentQueueQuery,
  listDocumentQueue,
  waitingDocumentCountsQuery,
} from '../../src/queries/documents/queue';
import { readProjectPapers } from '../../src/queries/projects/project-papers';

const PREFIX = 'DQX/';
const PROJECTS = { 1: 2_000, 2: 500 } as const;

async function seed(manager: string, engineer: string): Promise<void> {
  await remove();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const [account] = await tx<{ id: string }[]>`
        insert into accounts (id, type, name, created_by)
        values (app.uuid_v7(), 'farm', 'DQX plan customer', ${manager}) returning id`;
      for (const [entity, count] of Object.entries(PROJECTS)) {
        await tx`
          insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                                scheme, flow, owner_id, created_by)
          select app.uuid_v7(), ${Number(entity)}, ${PREFIX} || ${entity} || '/' || g, '2098-99',
                 app.uuid_v7(), ${account?.id ?? ''}, 'farmer_pumps', 'none', 'standard', ${manager},
                 ${manager}
            from generate_series(1, ${count}::int) g`;
      }
      await tx`
        insert into document_requests (id, entity_id, project_id, account_id, step_key,
                                       requirement_keys, requested_on, requested_by, send_outcome,
                                       sent_at)
        select app.uuid_v7(), p.entity_id, p.id, p.account_id, 'survey',
               array['electricity_bill', 'identity_proof', 'site_photos'], '2098-01-01', ${manager},
               'no_chat', now()
          from projects p where p.project_no like ${`${PREFIX}%`}`;
      await tx`
        insert into document_intakes (id, entity_id, request_id, project_id, account_id, thread_id,
                                      message_id, source_file_id, state, sender_is_customer,
                                      scan_clean, masked_file_id, suggested_kind, confidence,
                                      classified_at, review_reason, document_id, created_by,
                                      created_at)
        select app.uuid_v7(), r.entity_id, r.id, r.project_id, r.account_id, app.uuid_v7(),
               app.uuid_v7(), app.uuid_v7(),
               case when n = 1 then 'masked' else 'ready' end, true, true, app.uuid_v7(),
               'electricity_bill', 0.5, now(), case when n = 1 then 'trial' end,
               case when n = 1 then null else app.uuid_v7() end, ${manager},
               now() - make_interval(mins => (abs(hashtext(r.id::text)) % 50000) + n)
          from document_requests r cross join generate_series(1, 10) n
         where r.project_id in (select id from projects where project_no like ${`${PREFIX}%`})`;
      await tx`
        insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        select app.uuid_v7(), p.entity_id, p.id, ${engineer}, ${manager}
          from projects p where p.entity_id = 1 and p.project_no like ${`${PREFIX}%`}
         order by p.id limit 12`;
    }),
  );
  await asMigrator(async (m) => {
    for (const table of [
      'projects',
      'document_requests',
      'document_intakes',
      'project_assignments',
    ]) {
      await m.unsafe(`analyze ${table}`);
    }
  });
}

async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const projects = tx`select id from projects where project_no like ${`${PREFIX}%`}`;
      await tx`delete from document_intakes where project_id in (${projects})`;
      await tx`delete from document_requests where project_id in (${projects})`;
      await tx`delete from project_assignments where project_id in (${projects})`;
      await tx`delete from projects where project_no like ${`${PREFIX}%`}`;
      await tx`delete from accounts where name = 'DQX plan customer'`;
    }),
  );
}

async function explain(label: string, who: Principal, after: string | null): Promise<void> {
  await asPrincipal(who, async (ctx) => {
    const started = performance.now();
    const page = await listDocumentQueue(ctx, { entityId: 1, after });
    const ms = performance.now() - started;
    const rows = (await ctx.tx.execute(
      sql`explain (analyze, buffers, costs off) ${documentQueueQuery(ctx, { entityId: 1, after })}`,
    )) as unknown as Record<string, string>[];
    process.stdout.write(
      `\n=== ${label}: ${String(page.items.length)} rows in ${ms.toFixed(1)} ms ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`,
    );
  });
}

async function main(): Promise<void> {
  await prepareDatabase();
  const manager = await createTestPrincipal('project_manager', [1]);
  const engineer = await createTestPrincipal('field_engineer', [1]);
  const executive = await createTestPrincipal('executive', [1, 2, 3, 4]);
  await seed(manager.id, engineer.id);
  try {
    const [counts] = await asMigrator(
      (m) => m<{ intakes: number; waiting: number }[]>`
        select count(*)::int as intakes, count(*) filter (where state = 'masked')::int as waiting
          from document_intakes`,
    );
    process.stdout.write(`\nrows: ${JSON.stringify(counts)}\n`);
    await explain('Project Manager, first page of company 1', manager, null);
    const first = await asPrincipal(manager, (ctx) => listDocumentQueue(ctx, { entityId: 1 }));
    await explain('Project Manager, second page of company 1', manager, first.next);
    await explain('Field Engineer on 12 projects, first page', engineer, null);
    await asPrincipal(executive, async (ctx) => {
      const rows = (await ctx.tx.execute(
        sql`explain (analyze, buffers, costs off) ${waitingDocumentCountsQuery(ctx)}`,
      )) as unknown as Record<string, string>[];
      process.stdout.write(
        `\n=== Executive, the documents waiting in each of four companies ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}\n`,
      );
    });
    await asPrincipal(manager, async (ctx) => {
      const [project] = (await ctx.tx.execute(
        sql`select id from projects where project_no = ${`${PREFIX}1/1`}`,
      )) as unknown as { id: string }[];
      const started = performance.now();
      await readProjectPapers(ctx, { entityId: 1, projectId: project?.id ?? '' });
      process.stdout.write(
        `\n=== Project Manager, a project's asks for its tab: ${(performance.now() - started).toFixed(1)} ms ===\n`,
      );
      const rows = (await ctx.tx.execute(
        sql`explain (analyze, buffers, costs off)
            select count(*) from document_intakes
             where project_id = ${project?.id ?? ''} and state = 'masked' and classified_at is not null`,
      )) as unknown as Record<string, string>[];
      process.stdout.write(`${rows.map((r) => Object.values(r)[0]).join('\n')}\n`);
    });
  } finally {
    await remove();
    await closeDb();
  }
}

void main();
