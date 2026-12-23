import { DomainError, hasGrant } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** Where a file's checked bytes are kept, and the name it is saved under: what a signature needs. */
export interface UploadPlace {
  bucket: string;
  key: string;
  name: string;
}

/** A vault file the caller may open: what its opening records, and where its upload is kept. */
export interface OpenVaultFile {
  id: string;
  /** Null for a file of the whole group. */
  entityId: number | null;
  title: string;
  sensitivity: string;
  sourceType: string;
  upload: UploadPlace;
}

const missing = (id: string) =>
  new DomainError('not_found', `vault file ${id} is not readable`, {
    reason: 'knowledge_file_missing',
  });

/**
 * Whether an archived file's contents stay open to the caller: only for a holder of
 * `knowledge.vault.write`. A file tagged for the wrong people is archived and added again, and its
 * old address must then show nothing of it to them, neither the file nor a recording's transcript.
 */
export const opensArchived = (ctx: Pick<Ctx, 'principal'>): boolean =>
  hasGrant(ctx.principal.permissions, 'knowledge.vault.write', 'all');

/**
 * One vault file to open, download or play: read by its company and sensitivity
 * (`knowledge_files_read`), archived only for whom `opensArchived()`. Its upload is read under the
 * caller's own policies; a published file of the whole group, whose upload is stored under a company
 * outside the request, through `app.knowledge_group_upload()`, which applies the same rule. An
 * upload still in its checks, refused by them or deleted is refused in words, and so is an archived
 * file of the whole group whose upload is out of the request's reach.
 */
export async function openVaultFile(ctx: Ctx, knowledgeFileId: string): Promise<OpenVaultFile> {
  checkPermission(ctx.principal, 'knowledge.vault.read.staff', 'all');
  const k = schema.knowledgeFiles;
  const [row] = await ctx.tx
    .select({
      id: k.id,
      entityId: k.entityId,
      fileId: k.fileId,
      title: k.title,
      sensitivity: k.sensitivity,
      sourceType: k.sourceType,
      state: k.state,
      errorReason: k.errorReason,
    })
    .from(k)
    .where(
      and(
        eq(k.id, knowledgeFileId),
        or(inArray(k.entityId, [...ctx.entityIds]), isNull(k.entityId)),
      ),
    )
    .limit(1);
  if (row === undefined) throw missing(knowledgeFileId);
  if (row.state === 'archived' && !opensArchived(ctx)) throw missing(row.id);

  const { fileId, state, errorReason, ...facts } = row;
  const f = schema.files;
  const [own] = await ctx.tx
    .select({
      status: f.status,
      deletedAt: f.deletedAt,
      bucket: f.bucket,
      key: f.key,
      name: f.name,
    })
    .from(f)
    .where(and(eq(f.id, fileId), eq(f.purpose, 'knowledge')))
    .limit(1);
  if (own?.status === 'ready' && own.deletedAt === null) {
    return { ...facts, upload: { bucket: own.bucket, key: own.key, name: own.name } };
  }
  if (own === undefined && row.entityId === null) {
    const [shared] = (await ctx.tx.execute(
      sql`select bucket, key, name from app.knowledge_group_upload(${row.id})`,
    )) as unknown as UploadPlace[];
    if (shared !== undefined) return { ...facts, upload: { ...shared } };
  }
  // The upload's own row says how its checks stand; without it, the vault file's own state does.
  const rejected = own?.status === 'rejected' || errorReason === 'knowledge_file_rejected';
  const checking = own === undefined ? state === 'waiting' : own.deletedAt === null;
  if (rejected || checking) {
    throw new DomainError('conflict', `the upload of vault file ${row.id} is not ready`, {
      reason: rejected ? 'knowledge_file_rejected' : 'knowledge_upload_not_ready',
    });
  }
  if (own === undefined && state === 'archived') {
    throw new DomainError('not_found', `the upload of vault file ${row.id} is out of reach`, {
      reason: 'knowledge_file_archived',
    });
  }
  throw new DomainError('not_found', `the upload of vault file ${row.id} is gone`, {
    reason: 'file_missing',
  });
}
