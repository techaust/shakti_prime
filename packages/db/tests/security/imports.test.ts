import { newId, type Principal } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  inLetters,
  PIPELINE_SEED,
  principalFor,
  stageId,
  withoutContext,
} from '../../src/testing/index';

afterAll(closeDb);

const SHA = 'b'.repeat(64);
const IMPORT_TABLES = ['files', 'import_mapping_templates', 'import_jobs', 'import_rows'] as const;

/** The database's own message, whether the driver error is thrown bare or wrapped by Drizzle. */
async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    return cause instanceof Error ? cause.message : String(cause);
  }
  throw new Error('expected the statement to fail');
}

interface Fixture {
  fileId: string;
  templateId: string;
  jobId: string;
}

/** A file, template, job and two rows in one entity, written as the table owner. */
async function fixture(entityId: number, createdBy: string): Promise<Fixture> {
  const f: Fixture = { fileId: newId(), templateId: newId(), jobId: newId() };
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
        values (${f.fileId}, ${entityId}, 'import', 'test', ${`imports/${f.fileId}`}, 'leads.csv', 'text/csv', 10, ${SHA}, 'ready', ${createdBy})`;
      await tx`insert into import_mapping_templates (id, entity_id, kind, name, mapping_json, created_by)
        values (${f.templateId}, ${entityId}, 'leads', ${`template ${f.templateId}`}, '{}'::jsonb, ${createdBy})`;
      await tx`insert into import_jobs (id, entity_id, kind, file_id, template_id, format, columns_json, state, total_rows, created_by)
        values (${f.jobId}, ${entityId}, 'leads', ${f.fileId}, ${f.templateId}, 'csv', '["Name"]'::jsonb, 'uploaded', 2, ${createdBy})`;
      await tx`insert into import_rows (job_id, entity_id, row_no, raw_json, created_by)
        values (${f.jobId}, ${entityId}, 1, '{"Name": "one"}'::jsonb, ${createdBy}),
               (${f.jobId}, ${entityId}, 2, '{"Name": "two"}'::jsonb, ${createdBy})`;
    }),
  );
  return f;
}

async function seen(principal: Principal, query: SQL): Promise<number> {
  return asPrincipal(principal, async ({ tx }) => {
    const rows = (await tx.execute(query)) as unknown as { n: number }[];
    return rows[0]?.n ?? -1;
  });
}

function countOf(table: (typeof IMPORT_TABLES)[number], f: Fixture): SQL {
  switch (table) {
    case 'files':
      return sql`select count(*)::int as n from files where id = ${f.fileId}`;
    case 'import_mapping_templates':
      return sql`select count(*)::int as n from import_mapping_templates where id = ${f.templateId}`;
    case 'import_jobs':
      return sql`select count(*)::int as n from import_jobs where id = ${f.jobId}`;
    case 'import_rows':
      return sql`select count(*)::int as n from import_rows where job_id = ${f.jobId}`;
  }
}

const expected = { files: 1, import_mapping_templates: 1, import_jobs: 1, import_rows: 2 };

let executive: Principal;
let gm1: Principal;
let gm2: Principal;
let caller1: Principal;
let one: Fixture;
let two: Fixture;

beforeAll(async () => {
  executive = await createTestPrincipal('executive');
  gm1 = await createTestPrincipal('general_manager', [1]);
  gm2 = await createTestPrincipal('general_manager', [2]);
  caller1 = await createTestPrincipal('tele_caller_cc', [1]);
  one = await fixture(1, gm1.id);
  two = await fixture(2, gm2.id);
});

describe('imports are seen only with imports.write in their entity (design §8)', () => {
  it.each(IMPORT_TABLES)('%s shows nothing without a request context', async (table) => {
    const [row] = await withoutContext<{ n: number }>(countOf(table, one));
    expect(row?.n).toBe(0);
  });

  it.each(IMPORT_TABLES)('%s shows a General Manager their own entity only', async (table) => {
    expect(await seen(gm1, countOf(table, one))).toBe(expected[table]);
    expect(await seen(gm1, countOf(table, two))).toBe(0);
    expect(await seen(gm2, countOf(table, two))).toBe(expected[table]);
  });

  it.each(IMPORT_TABLES)('%s shows an Executive every entity in the request', async (table) => {
    expect(await seen(executive, countOf(table, one))).toBe(expected[table]);
    expect(await seen(executive, countOf(table, two))).toBe(expected[table]);
    expect(await seen({ ...executive, entityIds: [2] }, countOf(table, one))).toBe(0);
  });

  it.each(IMPORT_TABLES)('%s shows nothing to a role without imports.write', async (table) => {
    expect(await seen(caller1, countOf(table, one))).toBe(0);
  });
});

describe('imports are written only as the caller, in the caller’s entity', () => {
  const insertFile = (entityId: number, createdBy: string) => {
    const id = newId();
    return sql`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
      values (${id}, ${entityId}, 'import', 'test', ${`imports/${id}`}, 'leads.csv', 'text/csv', 10, ${SHA}, 'pending', ${createdBy})`;
  };

  // An import file comes by the pre-signed upload, so a person records it pending (0102).
  it('lets a General Manager record an upload in their entity', async () => {
    await asPrincipal(gm1, ({ tx }) => tx.execute(insertFile(1, gm1.id)));
  });

  it('refuses a file in another entity, in another person’s name or by a role without imports.write', async () => {
    expect(await failure(asPrincipal(gm1, ({ tx }) => tx.execute(insertFile(2, gm1.id))))).toMatch(
      /row-level security/,
    );
    expect(await failure(asPrincipal(gm1, ({ tx }) => tx.execute(insertFile(1, gm2.id))))).toMatch(
      /row-level security/,
    );
    expect(
      await failure(asPrincipal(caller1, ({ tx }) => tx.execute(insertFile(1, caller1.id)))),
    ).toMatch(/row-level security/);
  });

  it('refuses a row for a job the caller cannot see', async () => {
    const row = sql`insert into import_rows (job_id, entity_id, row_no, raw_json, created_by)
      values (${two.jobId}, 1, 9, '{}'::jsonb, ${gm1.id})`;
    // Entity 1 is in scope, but the job lives in entity 2: the key or the policy refuses it.
    expect(await failure(asPrincipal(gm1, ({ tx }) => tx.execute(row)))).toMatch(
      /row-level security|foreign key/,
    );
  });

  it('keeps a row in its job’s entity, even for the table owner', async () => {
    const row = asMigrator(
      (m) => m`insert into import_rows (job_id, entity_id, row_no, raw_json, created_by)
        values (${one.jobId}, 2, 9, '{}'::jsonb, ${gm1.id})`,
    );
    expect(await failure(row)).toMatch(/import_rows_job_entity_fk/);
  });

  it('keeps a job with a file of its own entity, even for the table owner', async () => {
    // A file of the first company that no job uses yet: one file starts one job (0101).
    const fileId = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
        values (${fileId}, 1, 'import', 'test', ${`imports/${fileId}`}, 'leads.csv', 'text/csv', 10, ${SHA}, 'ready', ${gm1.id})`,
    );
    const job = asMigrator(
      (
        m,
      ) => m`insert into import_jobs (id, entity_id, kind, file_id, format, columns_json, created_by)
        values (${newId()}, 2, 'leads', ${fileId}, 'csv', '[]'::jsonb, ${gm1.id})`,
    );
    expect(await failure(job)).toMatch(/import_jobs_file_entity_fk/);
  });

  it('starts one job from one file, even for the table owner', async () => {
    const job = asMigrator(
      (
        m,
      ) => m`insert into import_jobs (id, entity_id, kind, file_id, format, columns_json, created_by)
        values (${newId()}, 1, 'leads', ${one.fileId}, 'csv', '[]'::jsonb, ${gm1.id})`,
    );
    expect(await failure(job)).toMatch(/import_jobs_file_unique/);
  });

  it('updates the working columns of a job and a row, never what the file said', async () => {
    await asPrincipal(gm1, async ({ tx }) => {
      await tx.execute(sql`update import_jobs set state = 'mapped' where id = ${one.jobId}`);
      await tx.execute(
        sql`update import_rows set state = 'valid' where job_id = ${one.jobId} and row_no = 1`,
      );
    });
    for (const statement of [
      sql`update import_rows set raw_json = '{}'::jsonb where job_id = ${one.jobId}`,
      sql`update import_jobs set columns_json = '[]'::jsonb where id = ${one.jobId}`,
      sql`update import_jobs set file_id = ${two.fileId} where id = ${one.jobId}`,
      sql`update import_mapping_templates set mapping_json = '{}'::jsonb where id = ${one.templateId}`,
      sql`delete from import_rows where job_id = ${one.jobId}`,
      sql`delete from import_jobs where id = ${one.jobId}`,
      sql`delete from files where id = ${one.fileId}`,
    ]) {
      expect(await failure(asPrincipal(gm1, ({ tx }) => tx.execute(statement)))).toMatch(
        /permission denied/,
      );
    }
  });

  it('changes nothing of an import file, which only the file checks could (0062)', async () => {
    const changed = await asPrincipal(gm1, async ({ tx }) => {
      const rows = (await tx.execute(
        sql`update files set key = 'elsewhere' where id = ${one.fileId} returning id`,
      )) as unknown as unknown[];
      return rows.length;
    });
    expect(changed).toBe(0);
  });

  it('changes nothing of another entity’s job', async () => {
    const changed = await asPrincipal(gm1, async ({ tx }) => {
      const rows = (await tx.execute(
        sql`update import_jobs set state = 'failed' where id = ${two.jobId} returning id`,
      )) as unknown as unknown[];
      return rows.length;
    });
    expect(changed).toBe(0);
  });
});

describe('the batch count of a job that committed before 0058 (0060)', () => {
  /** The backfill statement of migration 0060, as it was applied. */
  function backfill(): string {
    const text = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../../migrations/0060_last_mile.sql'),
      'utf8',
    );
    const statement = text
      .split('--> statement-breakpoint')
      .find((part) => part.includes('update public.import_jobs'));
    if (statement === undefined) throw new Error('0060 has no batch count backfill');
    return statement;
  }

  it('counts the highest batch the rows carry, and leaves the other jobs as they are', async () => {
    const counts = await asMigrator((m) =>
      m
        .begin(async (tx) => {
          const f = { committed: newId(), untouched: newId(), counted: newId() };
          for (const [jobId, batchCount] of [
            [f.committed, 0],
            [f.untouched, 0],
            [f.counted, 5],
          ] as const) {
            // Each job its own file: one file starts one job (0101).
            const fileId = newId();
            await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
              values (${fileId}, 1, 'import', 'test', ${`imports/${fileId}`}, 'leads.csv', 'text/csv', 10,
                      ${newId().replaceAll('-', '').padEnd(64, '0')}, 'ready', ${gm1.id})`;
            // Last changed long ago, so a change by the backfill shows in updated_at.
            await tx`insert into import_jobs (id, entity_id, kind, file_id, format, columns_json, state, total_rows, batch_count, created_by, updated_at)
              values (${jobId}, 1, 'leads', ${fileId}, 'csv', '["Name"]'::jsonb, 'committing', 3, ${batchCount}, ${gm1.id}, '2026-01-01T00:00:00Z')`;
          }
          // Rows of batches 1 and 3 and one still waiting; the untouched job has no row committed.
          for (const [jobId, rowNo, batch] of [
            [f.committed, 1, 1],
            [f.committed, 2, 3],
            [f.committed, 3, null],
            [f.untouched, 1, null],
            [f.counted, 1, 2],
          ] as const) {
            await tx`insert into import_rows (job_id, entity_id, row_no, raw_json, committed_batch, created_by)
              values (${jobId}, 1, ${rowNo}, '{"Name": "one"}'::jsonb, ${batch}, ${gm1.id})`;
          }
          await tx.unsafe(backfill());
          const rows = await tx<{ id: string; n: number; changed: boolean }[]>`
            select id, batch_count as n, updated_at > '2026-01-01T00:00:00Z' as changed
              from import_jobs where id in ${tx([f.committed, f.untouched, f.counted])}`;
          const byId = new Map(rows.map((r) => [r.id, { n: r.n, changed: r.changed }]));
          throw new RolledBack({
            committed: byId.get(f.committed),
            untouched: byId.get(f.untouched),
            counted: byId.get(f.counted),
          });
        })
        .catch((e: unknown) => {
          if (e instanceof RolledBack) return e.value;
          throw e;
        }),
    );
    // Only the job whose rows carry a batch is written; the others keep their updated_at.
    expect(counts).toEqual({
      committed: { n: 3, changed: true },
      untouched: { n: 0, changed: false },
      counted: { n: 5, changed: false },
    });
  });
});

/** Carries a transaction's answer out of the rollback that leaves nothing behind. */
class RolledBack extends Error {
  constructor(readonly value: unknown) {
    super('rolled back');
  }
}

describe('the import worker stops a job of its own company (imports.process)', () => {
  const worker = (entityIds: number[]) => principalFor('system:workers', entityIds);

  it('reads and stops a job of the company it acts for, and no other', async () => {
    const f = await fixture(1, gm1.id);
    const stop = (principal: Principal) =>
      asPrincipal(
        principal,
        async ({ tx }) =>
          (await tx.execute(
            sql`update import_jobs set state = 'failed' where id = ${f.jobId} returning id`,
          )) as unknown as unknown[],
      );
    expect(await seen(worker([2]), countOf('import_jobs', f))).toBe(0);
    expect(await stop(worker([2]))).toEqual([]);
    expect(await seen(worker([1]), countOf('import_jobs', f))).toBe(1);
    expect(await stop(worker([1]))).toHaveLength(1);
    // The rows stay out of its reach.
    expect(await seen(worker([1]), countOf('import_rows', f))).toBe(0);
  });
});

describe('app.import_accounts_in_use: the customers a rollback keeps', () => {
  /** A customers job with its committed rows, each a new customer of company 1. */
  async function accountsJob(names: string[]) {
    const f = await fixture(1, gm1.id);
    const ids = names.map(() => newId());
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`update import_jobs set kind = 'accounts', template_id = null where id = ${f.jobId}`;
        await tx`delete from import_rows where job_id = ${f.jobId}`;
        for (const [i, id] of ids.entries()) {
          await tx`insert into accounts (id, type, name, created_by)
            values (${id}, 'farm', ${names[i] ?? ''}, ${gm1.id})`;
          await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
            values (${newId()}, ${id}, 1, ${gm1.id}, ${gm1.id})`;
          await tx`insert into import_rows (job_id, entity_id, row_no, raw_json, state, created_type, created_id, created_by)
            values (${f.jobId}, 1, ${i + 1}, '{}'::jsonb, 'committed', 'account', ${id}, ${gm1.id})`;
        }
      }),
    );
    return { jobId: f.jobId, ids };
  }

  /** The helper's answer for the given customers, in id order. */
  const inUseQuery = (jobId: string, ids: readonly string[]) =>
    sql`select app.import_accounts_in_use(${jobId},
          array(select jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb)::uuid)) as id`;
  const inUse = (principal: Principal, jobId: string, ids: readonly string[]) =>
    asPrincipal(principal, async ({ tx }) =>
      ((await tx.execute(inUseQuery(jobId, ids))) as unknown as { id: string }[])
        .map((r) => r.id)
        .sort(),
    );

  it('names the customers another company took on since, past the caller’s companies', async () => {
    const { jobId, ids } = await accountsJob(['fixture free', 'fixture taken']);
    const [free, taken] = ids;
    // Company 2 takes the second customer on later, where company 1's GM sees nothing.
    await asMigrator(
      (m) => m`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
               values (${newId()}, ${taken ?? ''}, 2, ${gm2.id}, ${gm2.id})`,
    );
    expect(await inUse(gm1, jobId, ids)).toEqual([taken]);
    expect(await inUse(gm1, jobId, [free ?? ''])).toEqual([]);
  });

  it('counts an activity or a lead’s tag someone else added after the import, not the importer’s own', async () => {
    const { jobId, ids } = await accountsJob([
      'fixture noted',
      'fixture own note',
      'fixture tagged',
      'fixture quiet',
    ]);
    const [noted = '', ownNote = '', tagged = '', quiet = ''] = ids;
    const lead = newId();
    const tag = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into activities (id, entity_id, account_id, type, actor_principal_id, body)
          values (${newId()}, 1, ${noted}, 'note', ${gm2.id}, 'Called about the pump'),
                 (${newId()}, 1, ${ownNote}, 'note', ${gm1.id}, 'Checked the list')`;
        // A tag on a lead that is archived since: only the tag keeps the customer.
        await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, created_by, archived_at)
          values (${lead}, 1, ${tagged}, ${PIPELINE_SEED[0]?.id ?? ''}, ${stageId(1, 1)}, ${gm1.id}, ${gm1.id}, now())`;
        await tx`insert into tags (id, entity_id, name, created_by, updated_by)
          values (${tag}, 1, ${`fixture ${inLetters(tag.slice(-8))}`}, ${gm2.id}, ${gm2.id})`;
        await tx`insert into opportunity_tags (opportunity_id, account_id, tag_id, entity_id, created_by)
          values (${lead}, ${tagged}, ${tag}, 1, ${gm2.id})`;
      }),
    );
    expect(await inUse(gm1, jobId, ids)).toEqual([noted, tagged].sort());
    expect(await inUse(gm1, jobId, [ownNote, quiet])).toEqual([]);
  });

  it('names a customer with dealer terms, outstanding, or a change by someone else (DOM-V1)', async () => {
    const { jobId, ids } = await accountsJob([
      'fixture with terms',
      'fixture with outstanding',
      'fixture changed',
      'fixture changed by importer',
    ]);
    const [terms = '', outstanding = '', changed = '', own = ''] = ids;
    await asMigrator((m) =>
      m.begin(async (tx) => {
        // Company 2's terms count too: the customer is in use in the group.
        await tx`insert into dealer_terms (id, entity_id, account_id, credit_limit, credit_days, created_by)
          values (${newId()}, 2, ${terms}, 50000.00, 30, ${gm2.id})`;
        await tx`insert into dealer_outstanding (id, entity_id, account_id, outstanding, as_of, entered_by)
          values (${newId()}, 1, ${outstanding}, 100.00,
                  (now() at time zone 'Asia/Kolkata')::date, ${gm1.id})`;
        await tx`update accounts set updated_by = ${gm2.id} where id = ${changed}`;
        await tx`update accounts set updated_by = ${gm1.id} where id = ${own}`;
      }),
    );
    expect(await inUse(gm1, jobId, ids)).toEqual([terms, outstanding, changed].sort());
  });

  it('names both customers of a merge that can still be undone, and neither once it is undone', async () => {
    const { jobId, ids } = await accountsJob([
      'fixture kept in a merge',
      'fixture merged away',
      'fixture free of merges',
    ]);
    const [kept = '', merged = '', free = ''] = ids;
    const older = newId();
    const merges = [newId(), newId()];
    // The importer's own merges: an older customer into an imported one, an imported one into it.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into accounts (id, type, name, created_by)
          values (${older}, 'farm', 'fixture older', ${gm1.id})`;
        for (const [i, [k, a]] of [
          [kept, older],
          [older, merged],
        ].entries()) {
          await tx`insert into customer_merges (id, entity_id, kept_account_id, merged_account_id,
                                                moved_json, created_by)
            values (${merges[i] ?? ''}, 1, ${k ?? ''}, ${a ?? ''}, '{}'::jsonb, ${gm1.id})`;
        }
      }),
    );
    expect(await inUse(gm1, jobId, ids)).toEqual([kept, merged].sort());
    await asMigrator(
      (m) => m`update customer_merges set undone_at = now(), undone_by = ${gm1.id}
                where id = any (${merges}::uuid[])`,
    );
    expect(await inUse(gm1, jobId, ids)).toEqual([]);
    expect(await inUse(gm1, jobId, [free])).toEqual([]);
  });

  it('answers only the job’s own customers among those given, and locks them until the end', async () => {
    const { jobId, ids } = await accountsJob(['fixture locked']);
    const [locked = ''] = ids;
    const other = await accountsJob(['fixture of another job']);
    const [stranger = ''] = other.ids;
    // Another job's customer, taken on elsewhere, is not this job's to name.
    await asMigrator(
      (m) => m`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
               values (${newId()}, ${stranger}, 2, ${gm2.id}, ${gm2.id})`,
    );
    expect(await inUse(gm1, jobId, [locked, stranger])).toEqual([]);
    // While the rollback's transaction is open, nobody else may lock or take on that customer.
    const waited = await asPrincipal(gm1, async ({ tx }) => {
      await tx.execute(inUseQuery(jobId, [locked]));
      return asMigrator(async (m) => {
        try {
          await m`select id from accounts where id = ${locked} for key share nowait`;
          return 'free';
        } catch (e) {
          return (e as { code?: string }).code;
        }
      });
    });
    expect(waited).toBe('55P03');
  });

  it('is refused outside the job’s company or without imports.write', async () => {
    const { jobId } = await accountsJob(['fixture refused']);
    const refused = (e: unknown) =>
      e instanceof Error &&
      e.cause instanceof Error &&
      e.cause.message.includes('outside the request scope');
    await expect(inUse(gm2, jobId, [])).rejects.toSatisfy(refused);
    await expect(inUse(principalFor('tele_caller_cc', [1]), jobId, [])).rejects.toSatisfy(refused);
  });
});

describe('app.import_leads_in_use: the leads a rollback keeps (DOM-3)', () => {
  /** A leads job with its committed rows, each a new lead of company 1 by the importer. */
  async function leadsJob(count: number) {
    const f = await fixture(1, gm1.id);
    const account = newId();
    const ids = Array.from({ length: count }, () => newId());
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into accounts (id, type, name, created_by)
          values (${account}, 'farm', 'fixture lead customer', ${gm1.id})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${newId()}, ${account}, 1, ${gm1.id}, ${gm1.id})`;
        await tx`delete from import_rows where job_id = ${f.jobId}`;
        for (const [i, id] of ids.entries()) {
          await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, created_by, updated_by)
            values (${id}, 1, ${account}, ${PIPELINE_SEED[0]?.id ?? ''}, ${stageId(1, 1)}, ${gm1.id}, ${gm1.id}, ${gm1.id})`;
          await tx`insert into import_rows (job_id, entity_id, row_no, raw_json, state, created_type, created_id, created_by)
            values (${f.jobId}, 1, ${i + 1}, '{}'::jsonb, 'committed', 'opportunity', ${id}, ${gm1.id})`;
        }
      }),
    );
    return { jobId: f.jobId, ids, account };
  }

  const inUseQuery = (jobId: string, ids: readonly string[]) =>
    sql`select app.import_leads_in_use(${jobId},
          array(select jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb)::uuid)) as id`;
  const inUse = (principal: Principal, jobId: string, ids: readonly string[]) =>
    asPrincipal(principal, async ({ tx }) =>
      ((await tx.execute(inUseQuery(jobId, ids))) as unknown as { id: string }[])
        .map((r) => r.id)
        .sort(),
    );

  it('names a lead someone else has worked since, not one only the importer touched', async () => {
    const { jobId, ids, account } = await leadsJob(4);
    const [moved = '', noted = '', ownNote = '', quiet = ''] = ids;
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`update opportunities set updated_by = ${gm2.id} where id = ${moved}`;
        await tx`insert into activities (id, entity_id, opportunity_id, account_id, type, actor_principal_id, body)
          values (${newId()}, 1, ${noted}, ${account}, 'note', ${gm2.id}, 'Asked for a site visit'),
                 (${newId()}, 1, ${ownNote}, ${account}, 'note', ${gm1.id}, 'Checked the list')`;
      }),
    );
    expect(await inUse(gm1, jobId, ids)).toEqual([moved, noted].sort());
    expect(await inUse(gm1, jobId, [ownNote, quiet])).toEqual([]);
  });

  it('takes the importer from each lead, so a job another person committed is not all in use', async () => {
    // Uploaded by gm1, committed by another holder of imports.write: the leads are theirs.
    const { jobId, ids } = await leadsJob(2);
    const committer = await createTestPrincipal('general_manager', [1]);
    const [quiet = '', noted = ''] = ids;
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`update opportunities set created_by = ${committer.id}, updated_by = ${committer.id}
                  where id = any(${ids}::uuid[])`;
        await tx`insert into activities (id, entity_id, opportunity_id, account_id, type, actor_principal_id)
          select ${newId()}, 1, o.id, o.account_id, 'lead_created', ${committer.id}
            from opportunities o where o.id = ${quiet}`;
        await tx`insert into activities (id, entity_id, opportunity_id, account_id, type, actor_principal_id, body)
          select ${newId()}, 1, o.id, o.account_id, 'note', ${gm2.id}, 'Called back'
            from opportunities o where o.id = ${noted}`;
      }),
    );
    expect(await inUse(gm1, jobId, ids)).toEqual([noted]);
  });

  it('answers only the job’s own leads among those given', async () => {
    const { jobId } = await leadsJob(1);
    const other = await leadsJob(1);
    const [stranger = ''] = other.ids;
    await asMigrator(
      (m) => m`update opportunities set updated_by = ${gm2.id} where id = ${stranger}`,
    );
    expect(await inUse(gm1, jobId, [stranger])).toEqual([]);
  });

  it('is refused outside the job’s company or without imports.write', async () => {
    const { jobId } = await leadsJob(1);
    const refused = (e: unknown) =>
      e instanceof Error &&
      e.cause instanceof Error &&
      e.cause.message.includes('outside the request scope');
    await expect(inUse(gm2, jobId, [])).rejects.toSatisfy(refused);
    await expect(inUse(principalFor('tele_caller_cc', [1]), jobId, [])).rejects.toSatisfy(refused);
  });
});
