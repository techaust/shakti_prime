import {
  DomainError,
  ErasedFilesPurgedDto,
  PendingErasedFileDto,
  PurgeErasedFilesInput,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { defineCommand } from '../../command/define-command';

/**
 * The companies holding a file a privacy erasure deleted whose bytes are still due, for the hourly
 * files sweep (`app.erased_file_entities()`, `files.process` across the group).
 */
export async function erasedFileCompanies(ctx: Pick<RequestContext, 'tx'>): Promise<number[]> {
  const rows = (await ctx.tx.execute(
    sql`select app.erased_file_entities() as entity_id`,
  )) as unknown as { entity_id: number }[];
  return rows.map((r) => r.entity_id);
}

/**
 * At most `limit` of the company's files an erasure deleted whose bytes are still due, oldest
 * first, or only those of `fileIds` (`app.pending_erased_files()`, `files.process` for the
 * company): each with its bucket and every key it was stored under.
 */
export async function pendingErasedFiles(
  ctx: Pick<RequestContext, 'tx'>,
  entityId: number,
  limit: number,
  fileIds?: readonly string[],
): Promise<PendingErasedFileDto[]> {
  const named = fileIds === undefined ? null : `{${fileIds.join(',')}}`;
  const rows = await ctx.tx.execute(
    sql`select file_id as "fileId", bucket, key, original_key as "originalKey",
               content_type as "contentType"
          from app.pending_erased_files(${entityId}::smallint, ${limit}::int, ${named}::uuid[])`,
  );
  return z.array(PendingErasedFileDto).parse(rows);
}

/**
 * `privacy.files.purge` (DP1): the worker principal of one company records the files an erasure
 * deleted whose bytes the store has now deleted (`app.erased_files_gone()`), those still due only;
 * one the store refused is not named and stays due for the next run. One audit row per file.
 */
export const purgeErasedFiles = defineCommand({
  name: 'privacy.files.purge',
  permission: 'files.process',
  minScope: 'entity',
  input: PurgeErasedFilesInput,
  output: ErasedFilesPurgedDto,
  auditFields: ['bytesPending'],
  auditWhen: 'changed',
  async handler(ctx, input) {
    const entityId = ctx.entityIds.length === 1 ? ctx.entityIds[0] : undefined;
    if (entityId === undefined) {
      throw new DomainError('forbidden', 'the worker acts for one company at a time', {});
    }
    const rows = (await ctx.tx.execute(
      sql`select app.erased_files_gone(${entityId}::smallint, ${`{${input.fileIds.join(',')}}`}::uuid[]) as file_id`,
    )) as unknown as { file_id: string }[];
    for (const r of rows) {
      ctx.audit({
        aggregateType: 'file',
        aggregateId: r.file_id,
        entityId,
        before: { bytesPending: true },
        after: { bytesPending: false },
      });
    }
    return { purged: rows.length };
  },
});
