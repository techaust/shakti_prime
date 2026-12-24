import { DomainError, FileDto, RecordRenderedFileInput } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { eq } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { uploadKey } from '../../files/limits';
import { assertEntityInScope } from '../imports/shared';
import { toFileDto, writeFile } from './shared';

/**
 * `files.document.record` (ADR 0009, docs/03-roadmap-appendix/phase1.md §6.4): the render worker records a PDF
 * it rendered and stored, as `ready`, with the key its purpose and id name
 * (`<company>/<purpose>/<file id>.pdf`). It is not an upload: the worker made it from the BOS's own
 * template, so it skips the upload machine and its checks, as an import file stored by the import
 * screen does. Only the worker principal holds `files.process`. The worker picks the file's id
 * from the job, so a delivery that runs again finds the file it recorded and answers it unchanged;
 * an id already used for another file of another purpose, key or company is refused. Two deliveries
 * that print one file at the same moment (two people asking for one guide) record it once: the
 * second waits for the first and answers its file. With `awaitingBytes` it writes the row alone,
 * `pending`, before the worker stores the bytes; the same call without it then records the file
 * `ready`, unless the sweep of abandoned uploads has refused it since.
 */
export const recordRenderedFile = defineCommand({
  name: 'files.document.record',
  permission: 'files.process',
  minScope: 'entity',
  input: RecordRenderedFileInput,
  output: FileDto,
  auditFields: ['fileStatus', 'purpose', 'contentType', 'size'],
  unmaskedFields: [
    // The rendered file's SHA-256 in hexadecimal, as the store holds it.
    'sha256',
  ],
  // The file's name carries the document's number or the company's name; it stays out.
  auditInput: (input) => ({
    entityId: input.entityId,
    fileId: input.fileId,
    purpose: input.purpose,
    size: input.size,
  }),
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const key = uploadKey(input.entityId, input.purpose, input.fileId, 'application/pdf');
    if (input.key !== key) {
      throw new DomainError('validation_failed', 'a rendered file is stored under its own key', {
        reason: 'file_upload_mismatch',
      });
    }
    const f = schema.files;
    const to = input.awaitingBytes === true ? 'pending' : 'ready';
    const scanResult = {
      scanner: 'none',
      sanitising: 'rendered',
      ...(input.documentVersion === undefined ? {} : { documentVersion: input.documentVersion }),
    };
    const after = {
      fileStatus: to,
      purpose: input.purpose,
      contentType: 'application/pdf',
      size: input.size,
    };
    const [row] = await ctx.tx
      .insert(f)
      .values({
        id: input.fileId,
        entityId: input.entityId,
        purpose: input.purpose,
        bucket: input.bucket,
        key,
        name: input.name,
        contentType: 'application/pdf',
        size: input.size,
        sha256: input.sha256,
        status: to,
        scanResult,
        createdBy: ctx.principal.id,
      })
      .onConflictDoNothing()
      .returning();
    if (row === undefined) {
      const [existing] = await ctx.tx
        .select()
        .from(f)
        .where(eq(f.id, input.fileId))
        .limit(1)
        .for('update');
      const same =
        existing?.entityId === input.entityId &&
        existing.purpose === input.purpose &&
        existing.key === key &&
        (existing.status === 'ready' || existing.status === 'pending');
      if (!same) {
        throw new DomainError('conflict', `file ${input.fileId} is another file`, {
          reason: 'file_upload_mismatch',
        });
      }
      if (existing.status === 'ready' || to === 'pending') return toFileDto(existing);
      const { size, sha256 } = input;
      const ready = await writeFile(ctx, existing, { status: to, scanResult, size, sha256 });
      ctx.audit({
        aggregateType: 'file',
        aggregateId: ready.id,
        entityId: ready.entityId,
        before: { fileStatus: existing.status },
        after,
      });
      return toFileDto(ready);
    }
    ctx.audit({
      aggregateType: 'file',
      aggregateId: row.id,
      entityId: row.entityId,
      after,
    });
    return toFileDto(row);
  },
});
