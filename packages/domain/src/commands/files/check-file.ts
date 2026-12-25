import {
  ContinueFileCheckInput,
  DomainError,
  FileDto,
  FilePurposeSchema,
  type FileRejectReason,
  type KnowledgeErrorReason,
  KnowledgeSensitivitySchema,
  MarkFileReadyInput,
  MarkFileScannedInput,
  RejectFileInput,
  type StoredContentType,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { assertBytesStored } from '../../files/row-first';
import type { FileUploadState } from '../../state-machines/machines/file-upload';
import { assertEntityInScope } from '../imports/shared';
import { fireKnowledgeFileAsJob, holdVaultUpload } from '../knowledge/shared';
import { fireUpload, lockFile, scanResultOf, toFileDto, writeFile, type FileRow } from './shared';

/*
 * The checks before a file is usable (docs/04-architecture.md §9), run by the worker principal
 * (`files.process`, never a person's role) from `handleFileUploaded` in apps/web. Each records
 * codes and counts only.
 */

/** The file, which must belong to the company the worker names. */
async function lockInCompany(
  ctx: CommandContext,
  input: { entityId: number; fileId: string },
): Promise<FileRow> {
  assertEntityInScope(ctx.entityIds, input.entityId);
  const row = await lockFile(ctx, input.fileId);
  // Deleted while it was in its checks (an erasure): nothing of it is kept any more.
  if (row.entityId !== input.entityId || row.deletedAt !== null) {
    throw new DomainError('not_found', `file ${input.fileId} is not in the company`, {
      reason: 'file_missing',
    });
  }
  return row;
}

/** The purposes whose checks keep the last four digits of each number the masking step hid. */
const KEEPS_LAST_FOUR: ReadonlySet<string> = new Set(['customer_document', 'whatsapp_media']);

const record = (row: FileRow) => ({
  state: row.status as FileUploadState,
  storedMatches: null,
});

/**
 * The vault files waiting on a vault upload whose checks just ended (docs/03-roadmap-appendix/phase1.md §8.4),
 * read through `app.knowledge_files_waiting_on()` (`knowledge.index`, which the worker principal
 * holds) after holding the upload, so a vault file added at the same moment is either seen here
 * or sees the upload's new status itself (`knowledge.file.add`).
 */
async function vaultFilesWaitingOn(
  ctx: CommandContext,
  row: FileRow,
): Promise<{ knowledge_file_id: string; entity_id: number | null; sensitivity: string }[]> {
  if (row.purpose !== 'knowledge') return [];
  await holdVaultUpload(ctx.tx, row.id);
  return (await ctx.tx.execute(
    sql`select knowledge_file_id, entity_id, sensitivity
          from app.knowledge_files_waiting_on(${row.id}::uuid)`,
  )) as unknown as { knowledge_file_id: string; entity_id: number | null; sensitivity: string }[];
}

/** `files.file.mark_scanned`: the malware scan found nothing, or no scanner exists here. */
export const markFileScanned = defineCommand({
  name: 'files.file.mark_scanned',
  permission: 'files.process',
  minScope: 'entity',
  input: MarkFileScannedInput,
  output: FileDto,
  auditFields: ['fileStatus', 'verdict'],
  async handler(ctx, input) {
    // Only a runtime that is not hosted may accept a file no scanner looked at.
    if (input.verdict === 'not_scanned' && ctx.hosted) {
      throw new DomainError('forbidden', 'a hosted runtime accepts only scanned files', {
        reason: 'file_not_scanned',
      });
    }
    const row = await lockInCompany(ctx, input);
    const event = input.verdict === 'no_threats_found' ? 'scan' : 'skip_scan';
    const { to } = fireUpload(ctx, record(row), event);
    const updated = await writeFile(ctx, row, {
      status: to,
      scanResult: {
        ...scanResultOf(row),
        scanner: input.verdict === 'no_threats_found' ? 'guardduty' : 'none',
        verdict: input.verdict,
      },
    });
    ctx.audit({
      aggregateType: 'file',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { fileStatus: row.status },
      after: { fileStatus: to, verdict: input.verdict },
    });
    return toFileDto(updated);
  },
});

/** Whether a checked WhatsApp file may be a paper: a photo or a PDF, not sent as a sticker. */
function mayBeDocument(row: FileRow, contentType: StoredContentType): boolean {
  if (scanResultOf(row).sticker === true) return false;
  return contentType === 'application/pdf' || contentType.startsWith('image/');
}

/** `files.file.mark_ready`: the checked copy (re-encoded, checked or masked) is the one kept. */
export const markFileReady = defineCommand({
  name: 'files.file.mark_ready',
  permission: 'files.process',
  minScope: 'entity',
  input: MarkFileReadyInput,
  output: FileDto,
  auditFields: ['fileStatus', 'sanitising', 'contentType', 'size', 'regionsMasked'],
  unmaskedFields: [
    // The stored file's SHA-256 in hexadecimal, checked against the upload's.
    'stored.sha256',
  ],
  async handler(ctx, input) {
    const row = await lockInCompany(ctx, input);
    const { to } = fireUpload(ctx, record(row), 'ready');
    const updated = await writeFile(ctx, row, {
      status: to,
      key: input.stored.key,
      contentType: input.stored.contentType,
      size: input.stored.size,
      sha256: input.stored.sha256,
      // The upload the checked copy replaced goes next.
      ...(input.stored.key === row.key ? {} : { deleteRefusedSince: sql`now()` }),
      scanResult: {
        ...scanResultOf(row),
        sanitising: input.sanitising,
        regionsMasked: input.regionsMasked,
        ...(input.stored.key === row.key ? {} : { originalKey: row.key }),
        // Only a customer document, and a customer's WhatsApp file, which J7 may file as one,
        // keep what a filing needs of the numbers the masking step hid.
        ...(KEEPS_LAST_FOUR.has(row.purpose) && input.lastFour !== undefined
          ? { lastFour: input.lastFour }
          : {}),
      },
    });
    // Another delivery of the same upload may have put its own copy there meanwhile.
    await assertBytesStored(ctx, updated);
    // J7: a customer's photo or PDF, checked, may answer a request for documents. A sticker, a voice
    // note or a video is no document: it stays in the chat, and no model is ever shown it.
    if (row.purpose === 'whatsapp_media' && mayBeDocument(row, input.stored.contentType)) {
      ctx.emit({
        type: 'messaging.media.checked',
        entityId: row.entityId,
        aggregateType: 'file',
        aggregateId: row.id,
        payload: {},
      });
    }
    // A vault upload's vault files are sent to be read now that the upload is usable.
    for (const vault of await vaultFilesWaitingOn(ctx, row)) {
      ctx.emit({
        type: 'knowledge.file.index_requested',
        entityId: row.entityId,
        aggregateType: 'knowledge_file',
        aggregateId: vault.knowledge_file_id,
        payload: {
          knowledgeEntityId: vault.entity_id,
          sensitivity: KnowledgeSensitivitySchema.parse(vault.sensitivity),
        },
      });
    }
    ctx.audit({
      aggregateType: 'file',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { fileStatus: row.status, contentType: row.contentType, size: row.size },
      after: {
        fileStatus: to,
        sanitising: input.sanitising,
        contentType: input.stored.contentType,
        size: input.stored.size,
        regionsMasked: input.regionsMasked,
      },
    });
    return toFileDto(updated);
  },
});

/**
 * The purposes whose PDFs are masked one page per delivery: vault files, customer documents (J3)
 * and a customer's WhatsApp files (J7), which may become customer documents.
 */
const PAGED_PURPOSES: ReadonlySet<string> = new Set([
  'knowledge',
  'customer_document',
  'whatsapp_media',
]);

/**
 * `files.file.continue_check`: a vault PDF is masked one page per delivery (a page takes about half
 * a minute, and a delivery lives for a minute), so after each page the worker sends the file's
 * checks on with this command, which emits `files.file.uploaded` again carrying the pages kept so
 * far. A file no longer part way through its checks sends nothing.
 */
export const continueFileCheck = defineCommand({
  name: 'files.file.continue_check',
  permission: 'files.process',
  minScope: 'entity',
  input: ContinueFileCheckInput,
  output: FileDto,
  auditFields: ['fileStatus'],
  async handler(ctx, input) {
    const row = await lockInCompany(ctx, input);
    if (
      !PAGED_PURPOSES.has(row.purpose) ||
      (row.status !== 'scanned' && row.status !== 'not_scanned')
    ) {
      return toFileDto(row);
    }
    // Recorded with the file, in the same transaction as the event: a delivery that finds more
    // pages kept than were sent on knows the one that kept them died before it got here.
    const sent = scanResultOf(row).maskedPagesSent ?? 0;
    await writeFile(ctx, row, {
      scanResult: { ...scanResultOf(row), maskedPagesSent: Math.max(sent, input.maskedPages) },
    });
    ctx.emit({
      type: 'files.file.uploaded',
      entityId: row.entityId,
      aggregateType: 'file',
      aggregateId: row.id,
      payload: { purpose: FilePurposeSchema.parse(row.purpose), maskedPages: input.maskedPages },
    });
    ctx.audit({
      aggregateType: 'file',
      aggregateId: row.id,
      entityId: row.entityId,
      after: { fileStatus: row.status },
    });
    return toFileDto(row);
  },
});

/** The vault's own sentence for the refusals that have one; any other refusal says the general one. */
const VAULT_REASON: Partial<Record<FileRejectReason, KnowledgeErrorReason>> = {
  file_pdf_page_too_dense: 'knowledge_pdf_page_too_dense',
  file_masking_unavailable: 'knowledge_masking_unavailable',
};

/** `files.file.reject`: a check refused the file; the uploader sees why. */
export const rejectFile = defineCommand({
  name: 'files.file.reject',
  permission: 'files.process',
  minScope: 'entity',
  input: RejectFileInput,
  output: FileDto,
  auditFields: ['fileStatus', 'rejectReason', 'scanStatus', 'knowledgeState', 'errorReason'],
  async handler(ctx, input) {
    const row = await lockInCompany(ctx, input);
    const { to } = fireUpload(ctx, record(row), 'reject', { reason: input.reason });
    const scanStatus = input.scanStatus === undefined ? {} : { scanStatus: input.scanStatus };
    const updated = await writeFile(ctx, row, {
      status: to,
      // Its bytes go next.
      deleteRefusedSince: sql`now()`,
      scanResult: {
        ...scanResultOf(row),
        rejectReason: input.reason,
        ...scanStatus,
        originalKey: row.key,
      },
    });
    // A refused vault upload's vault files can never be read: they fail with that reason.
    for (const vault of await vaultFilesWaitingOn(ctx, row)) {
      const failed = fireKnowledgeFileAsJob(ctx, 'waiting', 'fail');
      const errorReason = VAULT_REASON[input.reason] ?? 'knowledge_file_rejected';
      await ctx.tx.execute(
        sql`select app.record_knowledge_index(${vault.knowledge_file_id}::uuid, ${failed},
                                              ${errorReason}, null)`,
      );
      ctx.audit({
        aggregateType: 'knowledge_file',
        aggregateId: vault.knowledge_file_id,
        entityId: vault.entity_id,
        before: { knowledgeState: 'waiting' },
        after: { knowledgeState: failed, errorReason },
      });
    }
    ctx.audit({
      aggregateType: 'file',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { fileStatus: row.status },
      after: { fileStatus: to, rejectReason: input.reason, ...scanStatus },
    });
    return toFileDto(updated);
  },
});
