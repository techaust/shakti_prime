'use server';

import {
  DomainError,
  FileDocumentIntakeInput,
  ListDocumentQueueInput,
  OpenWaitingDocumentInput,
  ProjectDocumentAsksInput,
  RejectDocumentIntakeInput,
  RequestDocumentsInput,
  SetDocumentTrialInput,
  type DocumentIntakeMoved,
  type DocumentQueueDto,
  type WaitingDocumentCountsDto,
  type DocumentSettingsDto,
  type DocumentRequestDto,
  type ProjectDocumentAsksDto,
} from '@shakti/contracts';
import {
  executeCommand,
  executeQuery,
  fileDocumentIntake,
  getStoredFile,
  listDocumentQueue,
  waitingDocumentCounts,
  readDocumentSettings,
  readProjectDocumentAsks,
  rejectDocumentIntake,
  requestDocuments,
  setDocumentTrial as setDocumentTrialCommand,
  viewDocumentIntake,
} from '@shakti/domain';
import { requireFileStore } from '../files/uploads';
import { toResult, type ActionResult } from './result';
import { commandOptions, everyTimeOptions, parseInput, requestMeta, signedIn } from './support';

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

/** The Documents tab: each step's missing papers and its latest ask. */
export async function loadProjectDocumentAsks(
  rawInput: unknown,
): Promise<ActionResult<ProjectDocumentAsksDto>> {
  return toResult('loadProjectDocumentAsks', async () => {
    const principal = await signedIn();
    const input = parseInput(ProjectDocumentAsksInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (ctx) => readProjectDocumentAsks(ctx, input),
      { name: 'loadProjectDocumentAsks' },
    );
  });
}

/** Documents waiting for a person, one page, oldest first. */
export async function loadDocumentQueue(
  rawInput: unknown,
): Promise<ActionResult<DocumentQueueDto>> {
  return toResult('loadDocumentQueue', async () => {
    const principal = await signedIn();
    const input = parseInput(ListDocumentQueueInput, rawInput);
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { entityIds: [input.entityId], requestId },
      (ctx) => listDocumentQueue(ctx, input),
      { name: 'loadDocumentQueue' },
    );
  });
}

/** How many documents wait in each of the person's companies, so one company's queue names the others. */
export async function loadWaitingDocumentCounts(): Promise<ActionResult<WaitingDocumentCountsDto>> {
  return toResult('loadWaitingDocumentCounts', async () => {
    const principal = await signedIn();
    const { requestId } = await requestMeta();
    return executeQuery(principal, { requestId }, (ctx) => waitingDocumentCounts(ctx), {
      name: 'loadWaitingDocumentCounts',
    });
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
): Promise<ActionResult<{ url: string }>> {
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
      everyTimeOptions(meta, sentWith),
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
    return { url: get.url };
  });
}

/** Settings › Document requirements: whether the company is in its trial. */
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

/** Settings › Document requirements: switches the company's trial on or off. */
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
