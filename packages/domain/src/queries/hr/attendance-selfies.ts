import { DueAttendanceSelfieDto } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';

/**
 * The selfies of the request's companies kept in `bucket` and stored before `before`, oldest first, at most `limit`,
 * through `app.attendance_selfies_due()` (`files.process`, the worker's): what the hourly files
 * sweep removes (docs/03-roadmap-appendix/phase4.md §8.5).
 */
export async function dueAttendanceSelfies(
  ctx: Pick<RequestContext, 'tx'>,
  bucket: string,
  before: Date,
  limit: number,
): Promise<DueAttendanceSelfieDto[]> {
  const rows = (await ctx.tx.execute(sql`
    select file_id, entity_id, bucket, key
      from app.attendance_selfies_due(${bucket}::text, ${before.toISOString()}::timestamptz, ${limit}::integer)`)) as unknown as {
    file_id: string;
    entity_id: number;
    bucket: string;
    key: string;
  }[];
  return rows.map((r) =>
    DueAttendanceSelfieDto.parse({
      fileId: r.file_id,
      entityId: r.entity_id,
      bucket: r.bucket,
      key: r.key,
    }),
  );
}
