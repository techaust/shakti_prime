import {
  IMPLEMENTED_IMPORT_KINDS,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type ImplementedImportKind,
  type ImportJobDto,
  type Principal,
  type RoleKey,
} from '@shakti/contracts';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  asPrincipal,
  closeDb,
  createReadyImportFile,
  createTestPrincipal,
  principalFor,
  ROLE_SEED,
  testPhone,
  testTag,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { Command } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { commitImportBatch, commitImportJob } from '../../src/commands/imports/commit-job';
import { createImportJob } from '../../src/commands/imports/create-job';
import { createLead } from '../../src/commands/crm/create-lead';
import { discardImportJob } from '../../src/commands/imports/discard';
import { assertImportKindRights } from '../../src/commands/imports/kind-rights';
import { failImportJob } from '../../src/commands/imports/fail-job';
import { mapImportJob } from '../../src/commands/imports/map-job';
import { maskImportIdentity } from '../../src/commands/imports/mask-identity';
import { previewImportJob } from '../../src/commands/imports/preview-job';
import { purgeImportRows, recordImportFilesDeleted } from '../../src/commands/imports/purge';
import { rollbackImportJob } from '../../src/commands/imports/rollback-job';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { listImportKinds } from '../../src/queries/imports/import-kinds';
import { importFilesToDelete } from '../../src/queries/imports/import-purge';
import {
  getImportJob,
  getImportReconciliation,
  listImportJobs,
  listImportRows,
} from '../../src/queries/imports/import-queries';
import { asShownNow } from '../shown-now';

/**
 * Throwing an import away (`imports.job.discard`, docs/runs/phase7/vs-buying.md) on real Postgres:
 * who may, from which states, what is cleared at once, what becomes of the file, and a check or an
 * adding that runs at the same moment, in both orders. With the read of the kinds a person may bring
 * in, held to what `imports.job.create` lets them.
 */

afterAll(closeDb);
vi.setConfig({ testTimeout: 60_000 });

function run<I extends z.ZodType, O extends z.ZodType>(
  principal: Principal,
  command: Command<I, O>,
  input: unknown,
  idempotencyKey?: string,
): Promise<z.output<O>> {
  return asPrincipal(principal, async (context) =>
    runCommand(
      command,
      { context, audit, outbox, ...(idempotencyKey === undefined ? {} : { idempotencyKey }) },
      await asShownNow(command, input),
    ),
  );
}

const workers = (): Principal =>
  principalFor('system:workers', [1], { id: SYSTEM_WORKERS_PRINCIPAL_ID });

const LEADS = {
  columns: { contactName: 'Name', phone: 'Mobile', village: 'Village' },
  defaults: { pipelineKey: 'farmer_pumps', accountType: 'farm', siteType: 'borewell' },
};

let gm: Principal;
let colleague: Principal;
let executive: Principal;

beforeAll(async () => {
  gm = await createTestPrincipal('general_manager', [1]);
  colleague = await createTestPrincipal('general_manager', [1]);
  executive = await createTestPrincipal('executive');
});

const ref = (job: Pick<ImportJobDto, 'id' | 'entityId'>) => ({
  entityId: job.entityId,
  jobId: job.id,
});

async function uploaded(
  by: Principal = gm,
  kind: ImplementedImportKind = 'leads',
  entityId = 1,
): Promise<ImportJobDto> {
  return run(by, createImportJob, {
    entityId,
    kind,
    fileId: await createReadyImportFile(entityId, by.id),
    format: 'csv',
    columns: ['Name', 'Mobile', 'Village'],
    rows: [
      ['Ram Lal', testPhone(), 'Sikar'],
      ['Sita Devi', testPhone(), 'Churu'],
      ['Gopal', '12', 'Idar'],
    ],
  });
}

async function mapped(): Promise<ImportJobDto> {
  const job = await uploaded();
  return run(gm, mapImportJob, { ...ref(job), mapping: LEADS });
}

async function previewed(): Promise<ImportJobDto> {
  const job = await mapped();
  return run(gm, previewImportJob, ref(job));
}

/** What the job's rows still hold, read past every policy. */
async function kept(jobId: string) {
  const [row] = await asMigrator(
    (m) => m<{ rows: number; said: number; job: string; purged: boolean }[]>`
      select count(*)::int as rows,
             count(*) filter (where r.raw_json <> '{}'::jsonb
                                    or r.normalised_json is not null)::int as said,
             max(j.state) as job, bool_and(j.purged_at is not null) as purged
        from import_jobs j join import_rows r on r.job_id = j.id
       where j.id = ${jobId}`,
  );
  return row;
}

const refused = (reason: string) => ({ code: 'conflict', details: { reason } });
const GONE = refused('import_job_transition_not_allowed');

describe('who may throw an import away', () => {
  it('refuses every role that holds no imports.write, before and past the command', async () => {
    const job = await uploaded();
    const refusedRoles: RoleKey[] = [];
    for (const { key } of ROLE_SEED) {
      const person = principalFor(key, [1]);
      if (person.permissions.some((g) => g.key === 'imports.write')) continue;
      refusedRoles.push(person.roleKey);
      await expect(run(person, discardImportJob, ref(job)), key).rejects.toMatchObject({
        code: 'forbidden',
      });
      await expect(
        asPrincipal(person, ({ tx }) =>
          tx.execute(sql`select app.discard_import_job(1::smallint, ${job.id}::uuid)`),
        ),
        key,
      ).rejects.toMatchObject({ cause: { code: '42501' } });
    }
    expect(refusedRoles).toEqual(
      expect.arrayContaining(['accounts', 'inventory_manager', 'store_manager', 'tele_caller_cc']),
    );
    expect(await kept(job.id)).toMatchObject({ said: 3, job: 'uploaded' });
  });

  it('gives the function to the app alone, not to the reader pool or a report', async () => {
    const [may] = await asMigrator(
      (m) => m<Record<string, boolean>[]>`
        select has_function_privilege('app_user', f, 'EXECUTE') as app,
               has_function_privilege('app_reader', f, 'EXECUTE') as reader,
               has_function_privilege('readonly_reporter', f, 'EXECUTE') as reporter
          from (values ('app.discard_import_job(smallint, uuid)')) as x(f)`,
    );
    expect(may).toEqual({ app: true, reader: false, reporter: false });
  });

  it('refuses the workers and any principal that is no person, whatever it holds', async () => {
    const job = await uploaded();
    const robot = principalFor('agent:copilot', [1], {
      permissions: [{ key: 'imports.write', scope: 'all' }],
    });
    for (const principal of [workers(), robot]) {
      await expect(run(principal, discardImportJob, ref(job))).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    // The database asks the same, past the command.
    await expect(
      asPrincipal(robot, ({ tx }) =>
        tx.execute(sql`select app.discard_import_job(1::smallint, ${job.id}::uuid)`),
      ),
    ).rejects.toMatchObject({ cause: { code: '42501' } });
    expect(await kept(job.id)).toMatchObject({ said: 3, job: 'uploaded' });
  });

  it('refuses another company, named by its own company or by the person’s', async () => {
    const theirs = await createTestPrincipal('general_manager', [2]);
    const job = await uploaded(theirs, 'leads', 2);
    await expect(run(gm, discardImportJob, ref(job))).rejects.toMatchObject({ code: 'forbidden' });
    await expect(run(gm, discardImportJob, { entityId: 1, jobId: job.id })).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(
      asPrincipal(gm, ({ tx }) =>
        tx.execute(sql`select app.discard_import_job(2::smallint, ${job.id}::uuid)`),
      ),
    ).rejects.toMatchObject({ cause: { code: '42501' } });
    await expect(
      asPrincipal(gm, ({ tx }) =>
        tx.execute(sql`select app.discard_import_job(1::smallint, ${job.id}::uuid)`),
      ),
    ).rejects.toMatchObject({ cause: { code: '42501' } });
    expect(await kept(job.id)).toMatchObject({ said: 3, job: 'uploaded' });
  });

  it('lets a colleague of the company who may import throw it away, as they may go on with it', async () => {
    const job = await uploaded();
    expect((await run(colleague, discardImportJob, ref(job))).state).toBe('discarded');
  });

  it('asks the rights of the kind: opening stock, vendors and items by an Executive, not a General Manager', async () => {
    const everywhere: Principal = { ...executive, entityIds: [...ALL_ENTITY_IDS] };
    for (const kind of [
      'opening_stock',
      'vendors',
      'items',
      'installed_base',
      'pin_codes',
    ] as const) {
      const job = await uploaded(everywhere, kind);
      // An opening stock file carries costs, so its import is not even there for a General Manager.
      await expect(run(gm, discardImportJob, ref(job)), kind).rejects.toMatchObject({
        code: kind === 'opening_stock' ? 'not_found' : 'forbidden',
      });
      expect(await kept(job.id), kind).toMatchObject({ said: 3, job: 'uploaded' });
      if (kind === 'opening_stock') {
        // Its rows carry costs: the database asks for the cost right by itself.
        await expect(
          asPrincipal(gm, ({ tx }) =>
            tx.execute(sql`select app.discard_import_job(1::smallint, ${job.id}::uuid)`),
          ),
        ).rejects.toMatchObject({ cause: { code: '42501' } });
      }
      if (kind === 'items' || kind === 'pin_codes') {
        await expect(
          run({ ...executive, entityIds: [1] }, discardImportJob, ref(job)),
          kind,
        ).rejects.toMatchObject({ code: 'forbidden' });
      }
      expect((await run(everywhere, discardImportJob, ref(job))).state, kind).toBe('discarded');
    }
  });

  it('keeps an opening stock file from whoever moves stock and reads no costs', async () => {
    const everywhere: Principal = { ...executive, entityIds: [...ALL_ENTITY_IDS] };
    const job = await uploaded(everywhere, 'opening_stock');
    // No role is made so today: the two rights of a kind are asked one by one.
    const mover = principalFor('general_manager', [1], {
      permissions: [
        ...gm.permissions,
        { key: 'inventory.stock.adjust', scope: 'entity' },
        { key: 'inventory.stock.read', scope: 'entity' },
      ],
    });
    expect(mover.permissions.some((g) => g.key === 'finance.cost.read')).toBe(false);
    expect(await asPrincipal(mover, (ctx) => listImportKinds(ctx))).not.toContain('opening_stock');
    await expect(
      asPrincipal(mover, (ctx) => assertImportKindRights(ctx, 'opening_stock')),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(run(mover, discardImportJob, ref(job))).rejects.toMatchObject({
      code: 'not_found',
    });
    expect(await kept(job.id)).toMatchObject({ said: 3, job: 'uploaded' });
  });

  it('asks imports.write in the database itself, of a person who holds every other right', async () => {
    const job = await uploaded();
    const almost: Principal = {
      ...executive,
      entityIds: [1],
      permissions: executive.permissions.filter((g) => g.key !== 'imports.write'),
    };
    await expect(
      asPrincipal(almost, ({ tx }) =>
        tx.execute(sql`select app.discard_import_job(1::smallint, ${job.id}::uuid)`),
      ),
    ).rejects.toMatchObject({
      cause: { code: '42501', message: expect.stringContaining('imports.write') as string },
    });
    expect(await kept(job.id)).toMatchObject({ said: 3, job: 'uploaded' });
  });
});

describe('what throwing an import away does', () => {
  it.each([
    ['uploaded', () => uploaded()],
    ['mapped', () => mapped()],
    ['previewed', () => previewed()],
  ] as const)(
    'clears the rows of one that is %s at once, and keeps its counts',
    async (state, make) => {
      const job = await make();
      expect(job.state).toBe(state);
      expect(await kept(job.id)).toMatchObject({ rows: 3, said: 3 });
      const before = await asPrincipal(gm, (ctx) => getImportReconciliation(ctx, ref(job)));

      const gone = await run(gm, discardImportJob, ref(job));
      expect(gone).toMatchObject({
        state: 'discarded',
        totalRows: 3,
        validRows: job.validRows,
        invalidRows: job.invalidRows,
        committedRows: 0,
      });
      expect(gone.purgedAt).not.toBeNull();
      expect(await kept(job.id)).toEqual({ rows: 3, said: 0, job: 'discarded', purged: true });

      // Every reader finds the same: no cell of the file is left for anyone.
      for (const reader of [gm, colleague, { ...executive, entityIds: [1] }]) {
        const page = await asPrincipal(reader, (ctx) =>
          listImportRows(ctx, { ...ref(job), limit: 50 }),
        );
        expect(page.rows.map((r) => r.raw)).toEqual([{}, {}, {}]);
        expect((await asPrincipal(reader, (ctx) => getImportJob(ctx, ref(job)))).state).toBe(
          'discarded',
        );
      }
      const after = await asPrincipal(gm, (ctx) => getImportReconciliation(ctx, ref(job)));
      expect({ ...after, state: before.state }).toEqual(before);
      const list = await asPrincipal(gm, (ctx) => listImportJobs(ctx, { entityId: 1, limit: 25 }));
      expect(list.items.find((j) => j.id === job.id)?.state).toBe('discarded');
    },
  );

  it('clears exactly what the purge clears later: which row repeats another stays, by its number', async () => {
    const twice = testPhone();
    const known = testPhone();
    // Names of its own, so that no customer of an earlier run is suggested too.
    const tag = testTag(10);
    const { account } = await run(gm, createLead, {
      entityId: 1,
      pipelineKey: 'farmer_pumps',
      contact: { name: `Known customer ${tag}`, phone: known },
      account: { type: 'farm' },
    });
    const started = async () => {
      const job = await run(gm, createImportJob, {
        entityId: 1,
        kind: 'leads',
        fileId: await createReadyImportFile(1, gm.id),
        format: 'csv',
        columns: ['Name', 'Mobile', 'Village'],
        rows: [
          [`Ram Lal ${tag}`, twice, 'Sikar'],
          [`Ram Lal again ${tag}`, twice, 'Sikar'],
          [`Known ${tag}`, known, 'Churu'],
          ['', testPhone(), 'Idar'],
        ],
      });
      await run(gm, mapImportJob, { ...ref(job), mapping: LEADS });
      return run(gm, previewImportJob, ref(job));
    };
    const stored = (jobId: string) =>
      asMigrator(
        (m) => m<Record<string, unknown>[]>`
          select row_no, raw_json, normalised_json, errors_json, dedupe_json, undo_json, state,
                 created_id
            from import_rows where job_id = ${jobId} order by row_no`,
      );
    const [thrown, purged] = [await started(), await started()];
    const before = await asPrincipal(gm, (ctx) => getImportReconciliation(ctx, ref(thrown)));
    expect(before).toMatchObject({ rowsIn: 4, suggested: 1 });
    await run(gm, discardImportJob, ref(thrown));
    await asMigrator((m) =>
      m.begin(async (tx) => {
        // The trigger that stamps a change would set the time to now.
        await tx`set local session_replication_role = replica`;
        await tx`update import_jobs set updated_at = now() - interval '90 days' where id = ${purged.id}`;
      }),
    );
    for (let i = 0; i < 20 && (await kept(purged.id))?.purged !== true; i += 1) {
      await run(workers(), purgeImportRows, { entityId: 1 });
    }
    expect(await kept(purged.id)).toMatchObject({ said: 0, purged: true, job: 'previewed' });
    const rows = await stored(thrown.id);
    expect(rows).toEqual(await stored(purged.id));
    expect(rows[1]?.dedupe_json).toEqual({ inFileRowNo: 1, existing: [] });
    // Ids alone are left: no name, number or village of the file is in any row.
    expect(JSON.stringify(rows)).not.toMatch(/Ram Lal|Known|Sikar|Churu|Idar/);
    expect(JSON.stringify(rows)).toContain(account.id);
    for (const number of [twice, known])
      expect(JSON.stringify(rows)).not.toContain(number.slice(-10));
    const after = await asPrincipal(gm, (ctx) => getImportReconciliation(ctx, ref(thrown)));
    expect({ ...after, state: before.state }).toEqual(before);
  });

  it('leaves one audit row and one event, with counts and no cell of the file', async () => {
    const job = await previewed();
    await run(gm, discardImportJob, ref(job));
    const [rows, events] = await asMigrator(async (m) => [
      await m<{ text: string; actor: string; before: unknown; after: unknown }[]>`
        select row_to_json(a)::text as text, actor_principal_id as actor, before_json as before,
               after_json as after
          from audit_logs a
         where aggregate_id = ${job.id} and command = 'imports.job.discard'`,
      await m<{ payload: unknown }[]>`
        select payload_json as payload from outbox_events
         where aggregate_id = ${job.id} and type = 'imports.job.discarded'`,
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actor: gm.id,
      before: { state: 'previewed' },
      after: { state: 'discarded', clearedRows: 3 },
    });
    expect(rows[0]?.text).not.toMatch(/Ram Lal|Sita Devi|Sikar/);
    expect(events).toHaveLength(1);
    expect(events[0]?.payload).toMatchObject({ kind: 'leads', clearedRows: 3 });
  });

  it('answers a repeated key as the first time, and refuses a second throw', async () => {
    const job = await uploaded();
    const key = newId();
    const first = await run(gm, discardImportJob, ref(job), key);
    expect(await run(gm, discardImportJob, ref(job), key)).toEqual(first);
    await expect(run(gm, discardImportJob, ref(job))).rejects.toMatchObject(GONE);
    const [trail] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from audit_logs
         where aggregate_id = ${job.id} and command = 'imports.job.discard'`,
    );
    expect(trail?.n).toBe(1);
  });

  it('ends the import: it is not matched, checked, added or undone after', async () => {
    const job = await previewed();
    await run(gm, discardImportJob, ref(job));
    await expect(run(gm, mapImportJob, { ...ref(job), mapping: LEADS })).rejects.toMatchObject(
      refused('import_job_state'),
    );
    for (const command of [previewImportJob, commitImportJob, rollbackImportJob]) {
      await expect(run(gm, command, ref(job)), command.name).rejects.toMatchObject(
        refused('import_job_state'),
      );
    }
    // A batch the worker still holds adds nothing.
    expect((await run(gm, commitImportBatch, ref(job))).state).toBe('discarded');
  });

  it('is refused once adding has begun, and after it ended', async () => {
    const job = await previewed();
    await run(gm, commitImportJob, ref(job));
    await expect(run(gm, discardImportJob, ref(job))).rejects.toMatchObject(GONE);
    // The database refuses it too, past the command.
    await expect(
      asPrincipal(gm, ({ tx }) =>
        tx.execute(sql`select app.discard_import_job(1::smallint, ${job.id}::uuid)`),
      ),
    ).rejects.toMatchObject({ cause: { code: '55000' } });
    expect(await kept(job.id)).toMatchObject({ said: 3, job: 'committing' });
    await run(gm, commitImportBatch, ref(job));
    const done = await run(gm, commitImportBatch, ref(job));
    expect(done).toMatchObject({ state: 'committed', committedRows: 2 });
    await expect(run(gm, discardImportJob, ref(job))).rejects.toMatchObject(GONE);
    await run(gm, rollbackImportJob, ref(job));
    await expect(run(gm, discardImportJob, ref(job))).rejects.toMatchObject(GONE);

    const stopped = await previewed();
    await run(gm, commitImportJob, ref(stopped));
    await run(workers(), failImportJob, ref(stopped));
    await expect(run(gm, discardImportJob, ref(stopped))).rejects.toMatchObject(GONE);
    expect(await kept(stopped.id)).toMatchObject({ said: 3, job: 'failed' });
  });

  it('is refused once some rows went in and the others came back to be looked at', async () => {
    const job = await previewed();
    await run(gm, commitImportJob, ref(job));
    // Somebody takes the second row's customer on meanwhile, so that row is held back.
    const [second] = await asMigrator(
      (m) => m<{ phone: string }[]>`
        select raw_json ->> 'Mobile' as phone from import_rows
         where job_id = ${job.id} and row_no = 2`,
    );
    await run(gm, createLead, {
      entityId: 1,
      pipelineKey: 'farmer_pumps',
      contact: { name: 'Sita Devi', phone: second?.phone },
      account: { type: 'farm' },
    });
    let current = await run(gm, commitImportBatch, ref(job));
    while (current.state === 'committing') current = await run(gm, commitImportBatch, ref(job));
    expect(current).toMatchObject({ state: 'previewed', validRows: 2, committedRows: 1 });

    await expect(run(gm, discardImportJob, ref(job))).rejects.toMatchObject(
      refused('import_job_state'),
    );
    await expect(
      asPrincipal(gm, ({ tx }) =>
        tx.execute(sql`select app.discard_import_job(1::smallint, ${job.id}::uuid)`),
      ),
    ).rejects.toMatchObject({ cause: { code: '55000' } });
    expect(await kept(job.id)).toEqual({ rows: 3, said: 3, job: 'previewed', purged: false });
    // What went in is taken back by undoing it.
    expect((await run(gm, rollbackImportJob, ref(job))).state).toBe('rolled_back');
  });

  it('lets a request put no import in that state by itself, with its rows kept', async () => {
    const job = await uploaded();
    await expect(
      asPrincipal(gm, ({ tx }) =>
        tx.execute(sql`update import_jobs set state = 'discarded' where id = ${job.id}`),
      ),
    ).rejects.toMatchObject({ cause: { code: '23514' } });
  });

  it('throws away one the purge had cleared, keeping when', async () => {
    const job = await uploaded();
    const at = '2026-01-05T06:30:00.000Z';
    await asMigrator((m) => m`update import_jobs set purged_at = ${at} where id = ${job.id}`);
    expect(await run(gm, discardImportJob, ref(job))).toMatchObject({
      state: 'discarded',
      purgedAt: at,
    });
  });

  it('gives its file to the next purge at once, and the same list may be brought in again', async () => {
    const job = await uploaded();
    const listed = async () => {
      const ids: string[] = [];
      let after: string | undefined;
      for (;;) {
        const page = await asPrincipal(workers(), (ctx) =>
          importFilesToDelete(ctx, 1, { bucket: 'memory', after }),
        );
        if (page.length === 0) return ids;
        ids.push(...page.map((f) => f.id));
        after = page.at(-1)?.id;
      }
    };
    expect(await listed()).not.toContain(job.file.id);
    // Not yet: a job still open keeps its file, whoever asks.
    expect(
      await run(workers(), recordImportFilesDeleted, { entityId: 1, fileIds: [job.file.id] }),
    ).toMatchObject({ deleted: 0 });

    await run(gm, discardImportJob, ref(job));
    expect(await listed()).toContain(job.file.id);
    expect(
      await run(workers(), recordImportFilesDeleted, { entityId: 1, fileIds: [job.file.id] }),
    ).toMatchObject({ deleted: 1 });
    expect(await listed()).not.toContain(job.file.id);
    expect(
      (await asPrincipal(gm, (ctx) => getImportJob(ctx, ref(job)))).file.deletedAt,
    ).not.toBeNull();

    // The same content in a new upload starts afresh, and its adding is not taken for a repeat.
    const [content] = await asMigrator(
      (m) => m<{ sha256: string }[]>`select sha256 from files where id = ${job.file.id}`,
    );
    const again = await run(gm, createImportJob, {
      entityId: 1,
      kind: 'leads',
      fileId: await createReadyImportFile(1, gm.id, { sha256: content?.sha256 ?? '' }),
      format: 'csv',
      columns: ['Name', 'Mobile'],
      rows: [['Ram Lal', testPhone()]],
    });
    await run(gm, mapImportJob, {
      ...ref(again),
      mapping: { ...LEADS, columns: { contactName: 'Name', phone: 'Mobile' } },
    });
    await run(gm, previewImportJob, ref(again));
    expect((await run(gm, commitImportJob, ref(again))).state).toBe('committing');
  });

  it('is passed over by the row purge, and the identity pass ends on it without a fault', async () => {
    const job = await uploaded();
    await run(gm, discardImportJob, ref(job));
    await run(workers(), purgeImportRows, { entityId: 1 });
    await run(workers(), maskImportIdentity, ref(job));
    expect(await kept(job.id)).toEqual({ rows: 3, said: 0, job: 'discarded', purged: true });
  });
});

describe('a check or an adding that runs at that moment', () => {
  /**
   * Runs `first` in a transaction held open, starts `second` beside it until it waits on the first,
   * then lets the first end; answers how the second came out.
   */
  async function inTurn(
    first: Command<z.ZodType, z.ZodType>,
    second: Command<z.ZodType, z.ZodType>,
    input: unknown,
  ): Promise<unknown> {
    const pressed = await asShownNow(first, input);
    let ready!: (pid: number) => void;
    const held = new Promise<number>((resolve) => {
      ready = resolve;
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const holder = asPrincipal(gm, async (context) => {
      await runCommand(first, { context, audit, outbox }, pressed);
      const [me] = (await context.tx.execute(sql`select pg_backend_pid() as pid`)) as unknown as {
        pid: number;
      }[];
      ready(me?.pid ?? 0);
      await gate;
    });
    const pid = await Promise.race([held, holder.then(() => 0)]);
    const waiting = run(colleague, second, input).then(
      (value) => value,
      (error: unknown) => error,
    );
    try {
      await waitForLockWait(pid);
    } finally {
      release();
      await holder;
    }
    return waiting;
  }

  const erased = (c: unknown) => c as Command<z.ZodType, z.ZodType>;

  it('waits for a check that runs, then throws the checked import away', async () => {
    const job = await mapped();
    const out = await inTurn(erased(previewImportJob), erased(discardImportJob), ref(job));
    expect(out).toMatchObject({ state: 'discarded', validRows: 2, invalidRows: 1 });
    expect(await kept(job.id)).toEqual({ rows: 3, said: 0, job: 'discarded', purged: true });
  });

  it('leaves a check asked for at that moment nothing to check', async () => {
    const job = await mapped();
    const out = await inTurn(erased(discardImportJob), erased(previewImportJob), ref(job));
    expect(out).toMatchObject(refused('import_job_state'));
    expect(await kept(job.id)).toEqual({ rows: 3, said: 0, job: 'discarded', purged: true });
  });

  it('is refused when adding begins first, and no row is lost', async () => {
    const job = await previewed();
    const out = await inTurn(erased(commitImportJob), erased(discardImportJob), ref(job));
    expect(out).toMatchObject(GONE);
    expect(await kept(job.id)).toMatchObject({ said: 3, job: 'committing' });
    expect((await run(gm, commitImportBatch, ref(job))).committedRows).toBe(2);
  });

  it('stops an adding asked for a moment later, and nothing is added', async () => {
    const job = await previewed();
    const out = await inTurn(erased(discardImportJob), erased(commitImportJob), ref(job));
    expect(out).toMatchObject(refused('import_job_state'));
    const [made] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from import_rows
         where job_id = ${job.id} and created_id is not null`,
    );
    expect(made?.n).toBe(0);
  });
});

/** Polls until a backend other than `holder` waits on a lock it holds; fails after 10 s. */
async function waitForLockWait(holder: number): Promise<void> {
  const deadline = Date.now() + 9_000;
  await asMigrator(async (m) => {
    for (;;) {
      const [row] = await m<{ waiting: number }[]>`
        select count(*)::int as waiting from pg_stat_activity
         where pid <> ${holder} and wait_event_type = 'Lock'
           and ${holder} = any (pg_blocking_pids(pid))`;
      if ((row?.waiting ?? 0) > 0) return;
      if (Date.now() > deadline) throw new Error('the second did not wait on the first');
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  });
}

describe('the kinds of file a person may bring in', () => {
  const ROLES: RoleKey[] = ['executive', 'general_manager'];

  it.each(ROLES.flatMap((role) => [[role, [1]] as const, [role, [...ALL_ENTITY_IDS]] as const]))(
    'answers for %s in the companies %j exactly the kinds imports.job.create lets them start',
    async (role, entityIds) => {
      const person: Principal = { ...(await createTestPrincipal(role)), entityIds: [...entityIds] };
      const offered = await asPrincipal(person, (ctx) => listImportKinds(ctx));
      const startable: ImplementedImportKind[] = [];
      for (const kind of IMPLEMENTED_IMPORT_KINDS) {
        // A file that is not there: whoever may start the kind is told so, anyone else is refused.
        const outcome = await run(person, createImportJob, {
          entityId: 1,
          kind,
          fileId: newId(),
          format: 'csv',
          columns: ['Name'],
          rows: [['x']],
        }).then(
          () => 'started',
          (e: unknown) => (e as { code?: string }).code,
        );
        expect(['forbidden', 'not_found'], kind).toContain(outcome);
        if (outcome === 'not_found') startable.push(kind);
      }
      expect(offered).toEqual(startable);
      expect(offered).toContain('leads');
      // What the companies share is brought in with every one of them chosen, items by a General
      // Manager too; what carries a cost or a vendor only by an Executive.
      const all = entityIds.length > 1;
      expect(offered.includes('items')).toBe(all);
      expect(offered.includes('pin_codes')).toBe(all && role === 'executive');
      for (const kind of ['opening_stock', 'vendors', 'installed_base'] as const) {
        expect(offered.includes(kind), kind).toBe(role === 'executive');
      }
    },
  );

  it('is refused to a person who imports nothing', async () => {
    const caller = await createTestPrincipal('tele_caller_cc', [1]);
    await expect(asPrincipal(caller, (ctx) => listImportKinds(ctx))).rejects.toMatchObject({
      code: 'forbidden',
    });
  });
});
