import {
  FILES_LEGAL_HOLD_FLAG,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
} from '@shakti/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { setFeatureFlag } from '../../src/commands/admin/set-feature-flag';
import { recordPrintedKeys } from '../../src/commands/files/record-printed-keys';
import { recordUnusedFilesDeleted, retireUnusedFiles } from '../../src/commands/files/unused-files';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { printedKeysResume, unusedFilesDue } from '../../src/queries/files/file-queries';
import { WORKSHOP_DEFAULTS } from '../../src/workshop-defaults';

// The commands of the sweep of what nothing names (docs/05-database.md §7), on real Postgres: who
// may run them, their trail, the legal hold as an Executive switches it, and the days. What the
// definers offer is in packages/db/tests/security/unnamed-files.test.ts.

const DAYS = WORKSHOP_DEFAULTS.retention.unusedFileDays;
let executive: Principal;
let worker: Principal;
let bucket: string;

beforeAll(async () => {
  executive = await createTestPrincipal('executive', [1]);
  worker = principalFor('system:workers', [1], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
});
beforeEach(async () => {
  bucket = `unused-${newId()}`;
  await asMigrator(
    (m) =>
      m`delete from retention_runs where job in ('field-files-unused', 'printed-files-unnamed')`,
  );
});
afterAll(closeDb);

const run = <T>(principal: Principal, command: Parameters<typeof runCommand>[0], input: unknown) =>
  asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;

/** A survey photo no record names, which came `days` ago. */
async function photo(days = DAYS, entityId = 1): Promise<string> {
  const id = newId();
  await asMigrator(
    (
      m,
    ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status,
                              created_by, created_at, updated_at)
      values (${id}, ${entityId}, 'survey_photo', ${bucket}, ${`${String(entityId)}/survey_photo/${id}.jpg`},
              'Gate of Ramesh.jpg', 'image/jpeg', 1, ${'a'.repeat(64)}, 'ready', ${executive.id},
              now() - make_interval(days => ${days}, mins => 1),
              now() - make_interval(days => ${days}, mins => 1))`,
  );
  return id;
}
const retire = (principal: Principal, entityId = 1) =>
  run<{ retired: number; more: boolean }>(principal, retireUnusedFiles, {
    entityId,
    before: new Date().toISOString(),
  });
const dueNow = () =>
  asPrincipal(worker, async (ctx) =>
    (await unusedFilesDue(ctx, bucket, new Date(Date.now() + 60_000), 100)).map((f) => f.fileId),
  );
const recorded = (principal: Principal, fileIds: string[], entityId = 1) =>
  run(principal, recordUnusedFilesDeleted, {
    entityId,
    fileIds,
    before: new Date(Date.now() + 60_000).toISOString(),
  });
const trail = (command: string, ids: string[]) =>
  asMigrator(
    (m) => m<{ id: string; entity: number; before: unknown; after: unknown }[]>`
      select aggregate_id as id, entity_id as entity, before_json as before, after_json as after
        from audit_logs where command = ${command} and aggregate_id = any(${ids}::text[])`,
  );

describe('files.unused.retire and files.unused.record_deleted', () => {
  it('are refused to anyone without files.process, and outside the request’s company', async () => {
    const file = await photo();
    const others = [
      executive,
      await createTestPrincipal('field_engineer', [1]),
      principalFor('agent:triage', [1]),
    ];
    for (const principal of others) {
      await expect(retire(principal)).rejects.toMatchObject({ code: 'forbidden' });
      await expect(recorded(principal, [file])).rejects.toMatchObject({ code: 'forbidden' });
    }
    await expect(retire(worker, 2)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(recorded(worker, [file], 2)).rejects.toMatchObject({ code: 'forbidden' });
    expect(await dueNow()).toEqual([]);
  });

  it('drop a photo in two steps, one audit row a file each, with ids and states alone', async () => {
    const [first, second] = [await photo(), await photo()];
    const young = await photo(DAYS - 1);
    expect((await retire(worker)).retired).toBeGreaterThanOrEqual(2);
    expect((await dueNow()).sort()).toEqual([first, second].sort());
    const refused = await trail('files.unused.retire', [first, second, young]);
    expect(refused).toHaveLength(2);
    expect(refused).toContainEqual({
      id: first,
      entity: 1,
      before: { fileStatus: 'ready' },
      after: { fileStatus: 'rejected', rejectReason: 'file_unused' },
    });

    expect(await recorded(worker, [first, young])).toEqual({ deleted: 1 });
    expect(await recorded(worker, [first, young])).toEqual({ deleted: 0 });
    // The run stopped before the second: it is due again.
    expect(await dueNow()).toEqual([second]);
    expect(await trail('files.unused.record_deleted', [first, second, young])).toEqual([
      {
        id: first,
        entity: 1,
        before: { deletedAt: null },
        after: { deletedAt: expect.any(String) as string },
      },
    ]);
  });

  it('stop while an Executive has the company’s legal hold on', async () => {
    const file = await photo();
    const hold = (enabled: boolean) =>
      run(executive, setFeatureFlag, { key: FILES_LEGAL_HOLD_FLAG, entityId: 1, enabled });
    await hold(true);
    try {
      expect(await retire(worker)).toEqual({ retired: 0, more: false });
      expect(await trail('files.unused.retire', [file])).toEqual([]);
    } finally {
      await hold(false);
    }
    await retire(worker);
    expect(await dueNow()).toEqual([file]);
  });

  it('keep the same days in the workshop defaults and in the definer', async () => {
    const [row] = await asMigrator(
      (m) => m<{ body: string }[]>`
        select p.prosrc as body from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'app' and p.proname = 'unused_files_retire'`,
    );
    const days = [...(row?.body ?? '').matchAll(/now\(\) - interval '(\d+) days'/g)];
    expect(days.map((d) => Number(d[1]))).toEqual([DAYS]);
  });
});

describe('files.printed_keys.record', () => {
  const input = (resumeKey: string | null, entityId = 1) => ({
    entityId,
    startedAt: new Date().toISOString(),
    removed: 2,
    failed: 1,
    resumeKey,
  });

  it('is the worker’s alone, never for a company outside the request, and keeps where a run stopped', async () => {
    const key = `1/quote_pdf/${newId()}.pdf`;
    await expect(run(executive, recordPrintedKeys, input(key))).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(run(worker, recordPrintedKeys, input(null, 2))).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(await run(worker, recordPrintedKeys, input(key))).toEqual({ removed: 2, failed: 1 });
    expect(await asPrincipal(worker, (ctx) => printedKeysResume(ctx, 1))).toBe(key);
    const rows = await asMigrator(
      (m) => m<{ rows: number; error: string }[]>`
        select rows_affected as rows, error from retention_runs where job = 'printed-files-unnamed'`,
    );
    expect(rows).toEqual([{ rows: 2, error: 'the store refused 1 key' }]);
  });
});
