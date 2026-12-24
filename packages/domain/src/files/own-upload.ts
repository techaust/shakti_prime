import { DomainError, type FilePurpose } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { eq } from 'drizzle-orm';
import type { CommandContext } from '../command/context';

/**
 * Statuses of an upload whose bytes have not landed, or that its checks refused. Any other file
 * the caller uploaded is usable in a command, its checks still running or not: the field app
 * sends a command right after its photo's `complete` (F4's selfie and receipt; F3's survey photo,
 * signature, arrival photo and quality-check photo).
 */
export const UNUSABLE_UPLOAD_STATUSES = ['pending', 'rejected'] as const;
const UNUSABLE = new Set<string>(UNUSABLE_UPLOAD_STATUSES);

/**
 * A file the caller uploaded for `purpose` in the company, whose upload completed (its checks
 * may still be running) and whose bytes are still stored: a check-in's selfie, a claim's receipt
 * (docs/03-roadmap-appendix/phase4.md §8.5). Any other answers `not_found` with `reason`; the
 * insert policies hold the same rule. `field` is where the input names the file, as the path of an
 * input problem (`lines.2.receiptFileId`), for a form that asks for several.
 */
export async function assertOwnUpload(
  ctx: Pick<CommandContext, 'tx' | 'principal'>,
  fileId: string,
  entityId: number,
  purpose: FilePurpose,
  reason: string,
  field?: string,
): Promise<void> {
  const f = schema.files;
  const [file] = await ctx.tx
    .select({
      entityId: f.entityId,
      purpose: f.purpose,
      status: f.status,
      createdBy: f.createdBy,
      deletedAt: f.deletedAt,
    })
    .from(f)
    .where(eq(f.id, fileId))
    .limit(1);
  if (
    file?.entityId !== entityId ||
    file.purpose !== purpose ||
    file.createdBy !== ctx.principal.id ||
    file.deletedAt !== null ||
    UNUSABLE.has(file.status)
  ) {
    throw new DomainError('not_found', `file ${fileId} is not a usable ${purpose}`, {
      reason,
      ...(field === undefined ? {} : { field }),
    });
  }
}
