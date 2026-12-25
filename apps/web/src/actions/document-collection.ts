'use server';

import {
  DomainError,
  FileDocumentIntakeInput,
  OpenWaitingDocumentInput,
  RejectDocumentIntakeInput,
  RequestDocumentsInput,
  SetDocumentTrialInput,
  type DocumentIntakeMoved,
  type DocumentSettingsDto,
  type DocumentRequestDto,
} from '@shakti/contracts';
import {
  executeCommand,
  executeQuery,
  fileDocumentIntake,
  getStoredFile,
  readDocumentSettings,
  rejectDocumentIntake,
  requestDocuments,
  setDocumentTrial as setDocumentTrialCommand,
  viewDocumentIntake,
} from '@shakti/domain';
import { requireFileStore } from '../files/uploads';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn, unkeyedOptions } from './support';

/*
 * J7 document collection on WhatsApp (docs/03-roadmap-appendix/phase4.md §7.5): thin wrappers over
 * the asks, the queue of documents waiting for a person and the company's trial, each run in the
 * one company the page shows.
 */

/** The Documents tab: ask the project's customer on WhatsApp for a step's missing papers. */
export async function askForDocuments(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<DocumentRequestDto>> {
  return toResult('askForDocuments', async () => {
    const principal = await signedIn();
    const input = parseInput(RequestDocumentsInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      requestDocuments,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** Files a waiting document as the kind the person chooses. */
export async function fileWaitingDocument(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<DocumentIntakeMoved>> {
  return toResult('fileWaitingDocument', async () => {
    const principal = await signedIn();
    const input = parseInput(FileDocumentIntakeInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      fileDocumentIntake,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/** Rejects a waiting document, with the reason. */
export async function rejectWaitingDocument(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<DocumentIntakeMoved>> {
  return toResult('rejectWaitingDocument', async () => {
    const principal = await signedIn();
    const input = parseInput(RejectDocumentIntakeInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      rejectDocumentIntake,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}

/**
 * Opens a waiting document's masked copy in a new tab through a short-lived address, after
 * `documents.intake.view`, which refuses an identity paper without `documents.sensitive.read` and
 * audits each opening of one (review H1); row security on the copy decides again as it is read.
 */
export async function openWaitingDocument(
  rawInput: unknown,
  sentWith?: unknown,
): Promise<ActionResult<{ url: string; contentType: string }>> {
  return toResult('openWaitingDocument', async () => {
    const principal = await signedIn();
    const input = parseInput(OpenWaitingDocumentInput, rawInput);
    const meta = await requestMeta();
    const scope = { entityIds: [input.entityId], requestId: meta.requestId };
    const view = await executeCommand(
      principal,
      scope,
      viewDocumentIntake,
      input,
      unkeyedOptions(meta, sentWith),
    );
    const file = await executeQuery(principal, scope, (ctx) => getStoredFile(ctx, view.fileId), {
      name: 'openWaitingDocument',
    });
    if (file?.status !== 'ready' || file.deletedAt !== null) {
      throw new DomainError('not_found', 'file not visible', { reason: 'file_missing' });
    }
    const store = requireFileStore();
    if (store.bucket !== file.bucket) {
      throw new DomainError('not_found', 'file kept in another store', { reason: 'file_missing' });
    }
    const get = await store.presignGet(file.key, { filename: file.name, disposition: 'inline' });
    return { url: get.url, contentType: file.contentType };
  });
}

/** Settings › Papers to collect: whether the company is in its trial. */
export async function loadDocumentSettings(
  rawInput: unknown,
): Promise<ActionResult<DocumentSettingsDto>> {
  return toResult('loadDocumentSettings', async () => {
    const principal = await signedIn();
    const input = parseInput(SetDocumentTrialInput.pick({ entityId: true }), rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (ctx) => readDocumentSettings(ctx, input.entityId),
      { name: 'loadDocumentSettings' },
    );
  });
}

/** Settings › Papers to collect: switches the company's trial on or off. */
export async function setDocumentTrial(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<DocumentSettingsDto>> {
  return toResult('setDocumentTrial', async () => {
    const principal = await signedIn();
    const input = parseInput(SetDocumentTrialInput, rawInput);
    const meta = await requestMeta();
    return executeCommand(
      principal,
      { entityIds: [input.entityId], requestId: meta.requestId },
      setDocumentTrialCommand,
      input,
      commandOptions(meta, idempotencyKey),
    );
  });
}
