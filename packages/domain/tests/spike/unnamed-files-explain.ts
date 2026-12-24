// The plans of the sweep of what nothing names (docs/05-database.md §7):
// `pnpm --filter @shakti/domain exec tsx tests/spike/unnamed-files-explain.ts`.
// Fills the local database with 200,000 made-up photos of company 1 and 20,000 of company 2, 90 to
// 1,000 days old, each quality check of one checklist naming five of nine in ten of them, and 100,000
// recorded prints; then prints `EXPLAIN (ANALYZE, BUFFERS)` of the reads inside the definers as the
// table owner, and the time of the definers themselves as the worker: the first step of the pass, one
// in the middle, the refused files due and a page of a thousand keys. Removes what it made at the
// end. Local database only (prepareDatabase refuses any other host). Not part of CI.
import { newId, SYSTEM_WORKERS_PRINCIPAL_ID } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  entityMatrixFixture,
  prepareDatabase,
  principalFor,
  removeEntityMatrixFixture,
  type MigratorTx,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';

const BUCKET = 'unnamed-explain';
const PHOTOS = { 1: 200_000, 2: 20_000 } as const;
const PRINTS = 100_000;
const worker = principalFor('system:workers', [1], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
const out = (text: string) => process.stdout.write(`${text}\n`);

async function plan(label: string, query: (tx: MigratorTx) => Promise<readonly object[]>) {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const rows = (await query(tx)) as Record<string, string>[];
      out(`\n=== ${label} ===\n${rows.map((r) => Object.values(r)[0]).join('\n')}`);
      throw new Error('rolled back');
    }),
  ).catch((e: unknown) => {
    if (!(e instanceof Error) || e.message !== 'rolled back') throw e;
  });
}

async function timed(label: string, query: SQL): Promise<Record<string, unknown>[]> {
  const started = performance.now();
  const rows = await asPrincipal(
    worker,
    async ({ tx }) => (await tx.execute(query)) as unknown as Record<string, unknown>[],
  );
  out(`${label}: ${(performance.now() - started).toFixed(1)} ms`);
  return rows;
}

async function seed(): Promise<void> {
  await removeEntityMatrixFixture();
  await entityMatrixFixture();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const owner = (await tx<{ id: string }[]>`select id from principals order by id limit 1`)[0];
      for (const [company, count] of Object.entries(PHOTOS)) {
        await tx`
          insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status,
                             created_by, created_at, updated_at)
          select n.id, ${Number(company)}, 'qc_photo', ${BUCKET}, ${company} || '/qc_photo/' || n.id || '.jpg',
                 'photo.jpg', 'image/jpeg', 1, repeat('a', 64), 'ready', ${owner?.id ?? ''}, n.at, n.at
            from (select app.uuid_v7() as id, now() - make_interval(days => 90 + g % 900, secs => g) as at
                    from generate_series(1, ${count}::int) g) n`;
        await tx`
          insert into qc_inspections
          select (jsonb_populate_record(q, jsonb_build_object('id', app.uuid_v7(),
                   'photo_file_ids', to_jsonb(p.ids), 'state', 'rejected', 'reject_reason', 'volume',
                   'decided_at', now(), 'decided_by', (select id from principals where id <> q.submitted_by order by id limit 1)))).*
            from qc_inspections q,
                 (select array_agg(id) as ids
                    from (select id, row_number() over (order by id) as n from files
                           where bucket = ${BUCKET} and entity_id = ${Number(company)}) f
                   where n % 10 <> 0 group by n / 5) p
           where q.id = (select min(id::text)::uuid from qc_inspections
                          where entity_id = ${Number(company)} and reject_reason is distinct from 'volume')`;
      }
      await tx`
        insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
        select n.id, 1, 'quote_pdf', ${BUCKET}, '1/quote_pdf/' || n.id || '.pdf', 'quote.pdf', 'application/pdf',
               1, repeat('b', 64), 'ready', ${owner?.id ?? ''}
          from (select app.uuid_v7() as id from generate_series(1, ${PRINTS}::int)) n`;
    }),
  );
  await asMigrator((m) => m`analyze files, qc_inspections`);
}

async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from qc_inspections where reject_reason = 'volume'`;
      await tx`delete from files where bucket = ${BUCKET}`;
      await tx`delete from retention_runs where job = 'field-files-unused'`;
    }),
  );
  await removeEntityMatrixFixture();
}

await prepareDatabase();
try {
  await seed();
  const page = (after: string) => (tx: MigratorTx) => tx`
    explain (analyze, buffers, costs off)
    select f.id, f.created_at from files f
     where f.entity_id = 1
       and f.purpose in ('survey_photo', 'qc_photo', 'arrival_photo', 'signature', 'attendance_selfie', 'expense_receipt')
       and f.status = 'ready' and f.deleted_at is null
       and f.created_at < now() - interval '60 days'
       and (f.created_at, f.id) > (${after}::timestamptz, '00000000-0000-0000-0000-000000000000'::uuid)
     order by f.created_at, f.id limit 1000`;
  await plan('a page of the pass, from the oldest', page('-infinity'));
  const middle = new Date(Date.now() - 500 * 24 * 60 * 60 * 1000).toISOString();
  await plan('a page of the pass, from the middle', page(middle));
  await plan(
    'the quality checks that name a page of a thousand photos',
    (tx) => tx`
      explain (analyze, buffers, costs off)
      select distinct p.id from qc_inspections q cross join lateral unnest(q.photo_file_ids) as p(id)
       where q.photo_file_ids && (select array_agg(id) from (select id from files
                where bucket = ${BUCKET} and entity_id = 1 and purpose = 'qc_photo' order by created_at limit 1000) f)`,
  );
  const step = sql`select cardinality(file_ids) as refused, more
                     from app.unused_files_retire(1::smallint, now(), 1000)`;
  for (const n of [1, 2, 3]) {
    out(JSON.stringify((await timed(`app.unused_files_retire(), step ${String(n)}`, step))[0]));
  }
  await plan(
    'the refused files due, of company 1',
    (tx) => tx`
      explain (analyze, buffers, costs off)
      select f.id from files f
       where f.status = 'rejected' and f.deleted_at is null
         and f.scan_result ->> 'rejectReason' = 'file_unused' and f.bucket = ${BUCKET}
         and f.updated_at < now() + interval '1 hour' and f.entity_id = any (array[1])
       order by hashtextextended(f.id::text, 1), f.id limit 100`,
  );
  const due = await timed(
    'app.unused_files_due()',
    sql`select file_id from app.unused_files_due(${BUCKET}, now() + interval '1 minute', 100)`,
  );
  out(`due: ${String(due.length)}`);
  const keys = (
    await asMigrator(
      (m) => m<{ key: string }[]>`select key from files
        where bucket = ${BUCKET} and purpose = 'quote_pdf' order by key limit 999`,
    )
  ).map((r) => r.key);
  const unnamed = await timed(
    'app.printed_keys_unnamed(), a page of 1,000 keys',
    sql`select k from app.printed_keys_unnamed(1::smallint, ${BUCKET},
          array(select jsonb_array_elements_text(${JSON.stringify([...keys, `1/quote_pdf/${newId()}.pdf`])}::jsonb))) k`,
  );
  out(`unnamed: ${String(unnamed.length)}`);
} finally {
  await remove();
  await closeDb();
}
