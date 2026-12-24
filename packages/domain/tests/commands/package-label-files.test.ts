import { newId, SYSTEM_WORKERS_PRINCIPAL_ID, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { expirePackageLabels } from '../../src/commands/files/expire-package-labels';
import { recordRenderedFile } from '../../src/commands/files/record-rendered';
import { sweepUploads } from '../../src/commands/files/sweep-uploads';
import { uploadKey } from '../../src/files/limits';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { packageLabelsDue, retiredFilesDue } from '../../src/queries/files/file-queries';
import { WORKSHOP_DEFAULTS } from '../../src/workshop-defaults';
import { storeHolding } from '../fixtures/stored-bytes';

// The file of a dispatch's package labels, deleted 30 days after it was printed
// (docs/05-database.md §6.10): the command, its query and the days, on real Postgres. A file is
// aged by its `created_at`, as the table owner: the definers read the database's clock.

afterAll(closeDb);

const SHA = 'e'.repeat(64);
const DAYS = WORKSHOP_DEFAULTS.retention.packageLabelDays;

let executive: Principal;
let worker: Principal;

beforeAll(async () => {
  executive = await createTestPrincipal('executive', [1, 2]);
  worker = principalFor('system:workers', [1], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
});

const run = (principal: Principal, command: Parameters<typeof runCommand>[0], input: unknown) =>
  asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox, fileStore: storeHolding(input) }, input),
  );

/** A sheet as the render worker records it, printed `minutes` ago. */
async function printed(
  bucket: string,
  minutes: number,
  purpose: 'label_sheet' | 'package_label_sheet' = 'package_label_sheet',
): Promise<string> {
  const fileId = newId();
  await run(worker, recordRenderedFile, {
    entityId: 1,
    fileId,
    purpose,
    bucket,
    key: uploadKey(1, purpose, fileId, 'application/pdf'),
    name: '3 labels.pdf',
    size: 2048,
    sha256: SHA,
  });
  await asMigrator(
    (m) => m`update files set created_at = now() - make_interval(mins => ${minutes})
              where id = ${fileId}`,
  );
  return fileId;
}
const PAST = DAYS * 24 * 60 + 1;

const expired = (fileIds: string[], entityId = 1, before = new Date()) => ({
  entityId,
  fileIds,
  before: before.toISOString(),
});
const due = (principal: Principal, bucket: string, before = new Date()) =>
  asPrincipal(principal, async (ctx) =>
    (await packageLabelsDue(ctx, bucket, before, 100)).map((f) => f.fileId),
  );

describe('files.document.record, a sheet’s row before its bytes', () => {
  const sheet = (fileId: string, more: Record<string, unknown> = {}) => ({
    entityId: 1,
    fileId,
    purpose: 'package_label_sheet',
    bucket: 'labels-row-first',
    key: uploadKey(1, 'package_label_sheet', fileId, 'application/pdf'),
    name: '3 labels.pdf',
    size: 2048,
    sha256: SHA,
    ...more,
  });
  const row = async (fileId: string) => {
    const [found] = await asMigrator(
      (m) => m<{ status: string; size: number; sha: string; at: Date }[]>`
        select status, size, sha256 as sha, created_at as at from files where id = ${fileId}`,
    );
    return found;
  };

  it('records it pending, once, then ready with what the store kept', async () => {
    const fileId = newId();
    const begun = await run(worker, recordRenderedFile, sheet(fileId, { awaitingBytes: true }));
    expect(begun).toMatchObject({ id: fileId, status: 'pending' });
    const before = await row(fileId);
    // The job delivered again prints a PDF of other bytes: the row stands, with its days.
    await run(worker, recordRenderedFile, sheet(fileId, { awaitingBytes: true, size: 9 }));
    expect(await row(fileId)).toEqual(before);

    const kept = { size: 4096, sha256: 'd'.repeat(64) };
    expect(await run(worker, recordRenderedFile, sheet(fileId, kept))).toMatchObject({
      status: 'ready',
    });
    expect(await row(fileId)).toEqual({
      status: 'ready',
      size: 4096,
      sha: kept.sha256,
      at: before?.at,
    });
    // Once ready it never goes back.
    await run(worker, recordRenderedFile, sheet(fileId, { awaitingBytes: true }));
    expect((await row(fileId))?.status).toBe('ready');
    const audited = await asMigrator(
      (m) => m<{ was: string | null; now: string }[]>`
        select before_json ->> 'fileStatus' as was, after_json ->> 'fileStatus' as now from audit_logs
         where command = 'files.document.record' and aggregate_id = ${fileId} order by created_at`,
    );
    expect(audited).toEqual([
      { was: null, now: 'pending' },
      { was: 'pending', now: 'ready' },
    ]);
  });

  it('never records one the sweep has refused since', async () => {
    const fileId = newId();
    await run(worker, recordRenderedFile, sheet(fileId, { awaitingBytes: true }));
    await asMigrator(
      (m) => m`update files set created_at = now() - interval '25 hours' where id = ${fileId}`,
    );
    await run(worker, sweepUploads, { olderThanMinutes: 24 * 60 });
    await expect(run(worker, recordRenderedFile, sheet(fileId))).rejects.toMatchObject({
      code: 'conflict',
    });
    // Asked to wait for its bytes again, it is told they are not wanted.
    expect(
      await run(worker, recordRenderedFile, sheet(fileId, { awaitingBytes: true })),
    ).toMatchObject({ status: 'rejected' });
    expect((await row(fileId))?.status).toBe('rejected');
  });
});

describe('files.package_label.expire (the files sweep)', () => {
  it('is refused to anyone without files.process: a person, an Executive, an agent', async () => {
    const sheet = await printed(`labels-${newId()}`, PAST);
    for (const principal of [
      executive,
      await createTestPrincipal('inventory_manager', [1]),
      principalFor('agent:triage', [1]),
    ]) {
      await expect(run(principal, expirePackageLabels, expired([sheet]))).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
  });

  it('refuses a company outside the request, and passes over another company’s file', async () => {
    const bucket = `labels-${newId()}`;
    const sheet = await printed(bucket, PAST);
    await expect(run(worker, expirePackageLabels, expired([sheet], 2))).rejects.toMatchObject({
      code: 'forbidden',
    });
    const other = principalFor('system:workers', [2], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
    expect(await run(other, expirePackageLabels, expired([sheet], 2))).toEqual({ deleted: 0 });
    expect(await due(other, bucket)).toEqual([]);
    expect(await due(worker, bucket)).toEqual([sheet]);
  });

  it('records a sheet past its days once, with ids and the time alone, and keeps its row', async () => {
    const bucket = `labels-${newId()}`;
    const sheet = await printed(bucket, PAST);
    const serials = await printed(bucket, PAST, 'label_sheet');
    expect(await due(worker, bucket)).toEqual([sheet]);
    // It is no replaced file: the other rule of the sweep never offers it.
    const soon = new Date(Date.now() + 60_000);
    expect(await asPrincipal(worker, (ctx) => retiredFilesDue(ctx, bucket, soon, 100))).toEqual([]);

    const both = expired([sheet, serials]);
    expect(await run(worker, expirePackageLabels, both)).toEqual({ deleted: 1 });
    expect(await run(worker, expirePackageLabels, both)).toEqual({ deleted: 0 });
    expect(await due(worker, bucket)).toEqual([]);

    const rows = await asMigrator(
      (m) => m<{ id: string; status: string; gone: boolean }[]>`
        select id, status, deleted_at is not null as gone from files
         where id in ${m([sheet, serials])} order by created_at desc, id`,
    );
    expect(rows).toHaveLength(2);
    expect(rows).toContainEqual({ id: sheet, status: 'ready', gone: true });
    expect(rows).toContainEqual({ id: serials, status: 'ready', gone: false });

    const audited = await asMigrator(
      (m) => m<{ id: string; entity: number; before: unknown; after: unknown }[]>`
        select aggregate_id as id, entity_id as entity, before_json as before, after_json as after
          from audit_logs
         where command = 'files.package_label.expire' and aggregate_id in ${m([sheet, serials])}`,
    );
    expect(audited).toEqual([
      {
        id: sheet,
        entity: 1,
        before: { deletedAt: null },
        after: { deletedAt: expect.any(String) as string },
      },
    ]);
  });
});

describe('the days a package label’s file is kept', () => {
  it('run from the day it was stored, and a clock that is ahead takes no younger file', async () => {
    const bucket = `labels-${newId()}`;
    const young = await printed(bucket, DAYS * 24 * 60 - 60);
    const old = await printed(bucket, PAST);
    const ahead = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    for (const before of [new Date(), ahead]) {
      expect(await due(worker, bucket, before)).toEqual([old]);
    }
    expect(await run(worker, expirePackageLabels, expired([young, old], 1, ahead))).toEqual({
      deleted: 1,
    });
    expect(await due(worker, bucket, ahead)).toEqual([]);
  });

  it('are the same in the workshop defaults and in both definers', async () => {
    const rows = await asMigrator(
      (m) => m<{ name: string; body: string }[]>`
        select p.proname as name, p.prosrc as body
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'app' and p.proname in ('package_labels_due', 'package_labels_gone')
         order by 1`,
    );
    expect(rows.map((r) => r.name)).toEqual(['package_labels_due', 'package_labels_gone']);
    for (const { name, body } of rows) {
      expect(
        [...body.matchAll(/created_at < pg_catalog\.now\(\) - interval '(\d+) days'/g)].map((d) =>
          Number(d[1]),
        ),
        name,
      ).toEqual([DAYS]);
    }
  });
});
