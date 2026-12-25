import { DomainError, FileDto, RecordRenderedFileInput } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { eq } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { uploadKey } from '../../files/limits';
import { assertBytesStored, StoredBytesOther } from '../../files/row-first';
import { assertEntityInScope } from '../imports/shared';
import { attachQuotePdf } from '../sales/attach-quote-pdf';
import { scanResultOf, toFileDto, writeFile, type FileRow } from './shared';
import { assertNotBeingDeleted, reserveAgain } from './stored-bytes';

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
 * `pending`, before the worker stores the bytes (`storeRowFirst()`), and answers how the file stands:
 * `pending` to go on, `ready` when another delivery finished it, `rejected` when it was refused or
 * deleted meanwhile. The same call without it then records the file `ready`, once the store is
 * found to hold exactly its bytes, with a quote's PDF attached to its quote in the same step. A
 * paper the sweep of abandoned uploads refused is taken up again by a later job, but a sheet of
 * package labels, whose job never prints a sheet twice.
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
    const waits = input.awaitingBytes === true;
    const scanResult = {
      scanner: 'none',
      sanitising: 'rendered',
      ...(input.documentVersion === undefined ? {} : { documentVersion: input.documentVersion }),
      // How the customer stood when the bytes were made: kept while they wait, and asked for again
      // by the attach below, which takes it out of the row.
      ...(input.erasureSeen === undefined ? {} : { erasureSeen: input.erasureSeen }),
    };
    const after = {
      fileStatus: waits ? 'pending' : 'ready',
      purpose: input.purpose,
      contentType: 'application/pdf',
      size: input.size,
    };
    const finish = async (row: FileRow, before?: { fileStatus: string }) => {
      ctx.audit({
        aggregateType: 'file',
        aggregateId: row.id,
        entityId: row.entityId,
        ...(before === undefined ? {} : { before }),
        after,
      });
      if (!waits) {
        // The store first, while the file's row alone is held: then the customer and the quote.
        await assertBytesStored(ctx, row);
        if (input.quoteId !== undefined) {
          await ctx.run(attachQuotePdf, {
            entityId: input.entityId,
            quoteId: input.quoteId,
            fileId: row.id,
          });
        }
      }
      return toFileDto(row);
    };
    const [made] = await ctx.tx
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
        status: waits ? 'pending' : 'ready',
        scanResult,
        createdBy: ctx.principal.id,
      })
      .onConflictDoNothing()
      .returning();
    if (made !== undefined) return finish(made);

    const read = async () => {
      const [row] = await ctx.tx
        .select()
        .from(f)
        .where(eq(f.id, input.fileId))
        .limit(1)
        .for('update');
      if (
        row?.entityId !== input.entityId ||
        row.purpose !== input.purpose ||
        row.key !== key ||
        (row.status !== 'ready' && row.bucket !== input.bucket)
      ) {
        throw new DomainError('conflict', `file ${input.fileId} is another file`, {
          reason: 'file_upload_mismatch',
        });
      }
      return row;
    };
    let existing = await read();
    if (waits) {
      if (existing.status === 'ready' && existing.deletedAt === null) {
        // Recorded, and its bytes gone since (a deletion the store carried out late): made again.
        const store = ctx.fileStore;
        if (store?.bucket === existing.bucket && (await store.head(key)) === undefined) {
          existing = await writeFile(ctx, existing, { status: 'pending', scanResult });
        }
      }
      const again = input.purpose !== 'package_label_sheet';
      const reservation = await reserveAgain(ctx, existing, again, input.erasureSeen);
      const file = toFileDto(await read());
      // A file an erasure deleted while it was waiting is as good as refused.
      return reservation === 'refused' ? { ...file, status: 'rejected' as const } : file;
    }
    if (existing.status === 'ready') return toFileDto(existing);
    if (existing.status !== 'pending' || existing.deletedAt !== null) {
      throw new DomainError('conflict', `file ${input.fileId} is not waiting for its bytes`, {
        reason: 'file_upload_mismatch',
      });
    }
    assertNotBeingDeleted(ctx, existing);
    // Bytes made before an erasure this try has seen: they go, and it stores its own.
    if (scanResultOf(existing).erasureSeen !== input.erasureSeen) throw new StoredBytesOther(key);
    const { size, sha256 } = input;
    const ready = await writeFile(ctx, existing, { status: 'ready', scanResult, size, sha256 });
    return finish(ready, { fileStatus: existing.status });
  },
});
