'use server';

import {
  DomainError,
  FileCompleteRequest,
  FilePresignRequest,
  IdSchema,
  type FileDto,
  type FilePresignResponse,
  type RecheckFilesDto,
  type StoredRoundReleasedDto,
  type StoredRoundStoppedDto,
  type Principal,
} from '@shakti/contracts';
import {
  countFilesAwaitingChecks,
  executeCommand,
  executeQuery,
  getFile,
  recheckFiles as recheckFilesCommand,
  releaseStoredRound,
  storedRoundStopped,
  getStoredFileAcross,
  listCompanyFiles as listCompanyFilesQuery,
} from '@shakti/domain';
import { countRequest } from '../auth/request-cap';
import { defaultAuthDeps } from '../auth/deps';
import { FILE_ROUTE_CAP } from '../files/routes';
import { completeUploadFor, presignUpload, signUpload } from '../files/uploads';
import { toResult, type ActionResult } from './result';
import { commandOptions, companyRead, parseInput, requestMeta, signedIn } from './support';

/*
 * Uploads from the screens (docs/04-architecture.md §9): thin wrappers over the same flow as
 * `POST /api/v1/files/presign` and `/files/:id/complete`. The browser sends the bytes straight to
 * the signed address; these only record the file and check what landed.
 */

/**
 * The same cap per person as the upload routes (`FILE_ROUTE_CAP`, one count for both doors):
 * every call is audited, so a runaway screen must not fill the Activity log.
 */
async function withinUploadCap(principal: Principal): Promise<void> {
  const counted = await countRequest(
    defaultAuthDeps().keyValue,
    `files:${principal.id}`,
    FILE_ROUTE_CAP,
  );
  if (!counted.allowed) {
    throw new DomainError('rate_limited', 'too many upload calls', {
      retryAfter: counted.retryAfter,
    });
  }
}

/** Records the upload and answers its signed address; the uploader's own key per file. */
export async function startUpload(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<FilePresignResponse>> {
  return toResult('startUpload', async () => {
    const principal = await signedIn();
    await withinUploadCap(principal);
    const input = parseInput(FilePresignRequest, rawInput);
    const meta = await requestMeta();
    return presignUpload(principal, input, {
      requestId: meta.requestId,
      options: commandOptions(meta, idempotencyKey),
    });
  });
}

/** The bytes landed: the file waits for its checks. */
export async function finishUpload(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<FileDto>> {
  return toResult('finishUpload', async () => {
    const principal = await signedIn();
    await withinUploadCap(principal);
    const input = parseInput(FileCompleteRequest.extend({ fileId: IdSchema }).strict(), rawInput);
    const meta = await requestMeta();
    return completeUploadFor(principal, input.fileId, input.purpose, {
      requestId: meta.requestId,
      options: commandOptions(meta, idempotencyKey),
    });
  });
}

/** One file as it stands, for the uploader waiting on its checks. */
export async function fileStatus(rawFileId: unknown): Promise<ActionResult<FileDto>> {
  return toResult('fileStatus', async () => {
    const principal = await signedIn();
    const fileId = parseInput(IdSchema, rawFileId);
    const { requestId } = await requestMeta();
    const file = await executeQuery(principal, { requestId }, (ctx) => getFile(ctx, fileId), {
      name: 'fileStatus',
    });
    if (file === undefined) {
      throw new DomainError('not_found', 'file not visible', { reason: 'file_missing' });
    }
    return file;
  });
}

/**
 * A short-lived address that opens a checked file the caller may read; `download` makes the
 * browser save it instead of showing it (a recording the browser cannot play). The file's kind
 * comes with the address, so a page draws a picture and offers anything else to be opened.
 */
export async function openFile(
  rawFileId: unknown,
  rawDownload?: unknown,
): Promise<ActionResult<{ url: string; contentType: string }>> {
  return toResult('openFile', async () => {
    const principal = await signedIn();
    const fileId = parseInput(IdSchema, rawFileId);
    // Only a literal true downloads; anything else a caller sends opens the file as before.
    const download = rawDownload === true;
    const { requestId } = await requestMeta();
    const file = await getStoredFileAcross(
      principal,
      companyRead(principal, requestId, 'openFile'),
      fileId,
    );
    // Its days are over (`files.package_label.expire`): the person is told so, and what to do.
    if (file?.purpose === 'package_label_sheet' && file.deletedAt !== null) {
      throw new DomainError('not_found', 'package labels deleted after their days', {
        reason: 'package_labels_deleted',
      });
    }
    // A customer document opens only through its document (`documents.document.view`), so the opening of
    // an identity or bank paper is audited (J3, DATABASE §4.3); a customer's voice note plays only
    // through its message (`messaging.voice_note.play`), which audits each listen; and a vault file
    // only through its page's actions (`openKnowledgeFile`, `playKnowledgeRecording`), which keep
    // the vault's rules.
    if (
      file?.status !== 'ready' ||
      file.deletedAt !== null ||
      file.purpose === 'customer_document' ||
      file.purpose === 'knowledge' ||
      (file.purpose === 'whatsapp_media' && file.contentType.startsWith('audio/'))
    ) {
      throw new DomainError('not_found', 'file not visible', { reason: 'file_missing' });
    }
    const { url } = await signUpload(file, download);
    return { url, contentType: file.contentType };
  });
}

/** Each company's current logo and letterhead, for Settings › Companies. */
export async function listCompanyBranding(): Promise<ActionResult<FileDto[]>> {
  return toResult('listCompanyBranding', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (ctx) => listCompanyFilesQuery(ctx, ['entity_logo', 'letterhead']),
      { name: 'listCompanyBranding' },
    );
  });
}

/** Integration health: how many files have waited more than ten minutes for their checks. */
export async function filesAwaitingChecks(): Promise<ActionResult<{ count: number }>> {
  return toResult('filesAwaitingChecks', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    const count = await executeQuery(
      principal,
      { requestId },
      (ctx) => countFilesAwaitingChecks(ctx),
      { name: 'filesAwaitingChecks' },
    );
    return { count };
  });
}

/** Integration health, "Check files again": the waiting files go back to their checks. */
export async function recheckFiles(
  _input: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<RecheckFilesDto>> {
  return toResult('recheckFiles', async () => {
    const principal = await signedIn();
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      recheckFilesCommand,
      { olderThanMinutes: 10 },
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** Settings › Is everything working?: why files with no record are not deleted any more; null while they are. */
export async function storedFilesStop(): Promise<
  ActionResult<{ stop: StoredRoundStoppedDto | null }>
> {
  return toResult('storedFilesStop', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    const stop = await executeQuery(principal, { requestId }, (ctx) => storedRoundStopped(ctx), {
      name: 'storedFilesStop',
      // A copy that lags could show a count that has changed since.
      pool: 'app_user',
    });
    return { stop: stop ?? null };
  });
}

/** Settings › Is everything working?, "Let deleting go on": an Executive's word for the files they were shown. */
export async function releaseStoredFiles(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<StoredRoundReleasedDto>> {
  return toResult('releaseStoredFiles', async () => {
    const principal = await signedIn();
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      releaseStoredRound,
      rawInput,
      commandOptions(meta, idempotencyKey),
    );
  });
}
