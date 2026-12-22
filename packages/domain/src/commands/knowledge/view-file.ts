import {
  DomainError,
  hasGrant,
  KnowledgeFileViewDto,
  ViewKnowledgeFileInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';

const missing = (id: string) =>
  new DomainError('not_found', `vault file ${id} is not readable`, {
    reason: 'knowledge_file_missing',
  });

/**
 * `knowledge.file.view`: a person opens or downloads a vault file they may read, by its company and
 * sensitivity (`knowledge_files_read`); every opening is audited, and the screen then signs a
 * short-lived address for the upload. An archived file, which left Knowledge, opens only for a
 * holder of `knowledge.vault.write`: a file tagged for the wrong people is archived and added
 * again, and its old address must open nothing for them. An upload still in its checks, or refused
 * by them, does not open; nor does a file of the whole group in a request without the company its
 * upload is stored under, whose row that request may not read (`files_knowledge_read`).
 */
export const viewKnowledgeFile = defineCommand({
  name: 'knowledge.file.view',
  permission: 'knowledge.vault.read.staff',
  minScope: 'all',
  peopleOnly: true,
  input: ViewKnowledgeFileInput,
  output: KnowledgeFileViewDto,
  auditFields: ['title', 'sensitivity', 'sourceType'],
  async handler(ctx, input) {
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
      })
      .from(k)
      .where(
        and(
          eq(k.id, input.knowledgeFileId),
          or(inArray(k.entityId, [...ctx.entityIds]), isNull(k.entityId)),
        ),
      )
      .limit(1);
    if (row === undefined) throw missing(input.knowledgeFileId);
    if (
      row.state === 'archived' &&
      !hasGrant(ctx.principal.permissions, 'knowledge.vault.write', 'all')
    ) {
      throw missing(row.id);
    }
    const f = schema.files;
    const [file] = await ctx.tx
      .select({ status: f.status, deletedAt: f.deletedAt })
      .from(f)
      .where(and(eq(f.id, row.fileId), eq(f.purpose, 'knowledge')))
      .limit(1);
    if (file === undefined || file.deletedAt !== null) {
      throw new DomainError('not_found', `the upload of vault file ${row.id} is gone`, {
        reason: 'file_missing',
      });
    }
    if (file.status !== 'ready') {
      throw new DomainError('conflict', `the upload of vault file ${row.id} is ${file.status}`, {
        reason:
          file.status === 'rejected' ? 'knowledge_file_rejected' : 'knowledge_upload_not_ready',
      });
    }
    ctx.audit({
      aggregateType: 'knowledge_file',
      aggregateId: row.id,
      entityId: row.entityId,
      after: { title: row.title, sensitivity: row.sensitivity, sourceType: row.sourceType },
    });
    return { knowledgeFileId: row.id, fileId: row.fileId };
  },
});
