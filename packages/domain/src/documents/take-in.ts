import {
  DomainError,
  newId,
  type DocumentClassification,
  type DocumentIntakeReceived,
  type Principal,
  type ReserveFileDto,
} from '@shakti/contracts';
import { AGENT_DEFAULTS } from '../ai/agent-defaults';
import { classifyPictures } from '../ai/documents/evaluate';
import type { AiProvider } from '../ai/provider';
import type { ModelDocument } from '../ai/transport';
import { executeCommand, executeQuery } from '../command/execute';
import { classifyDocument } from '../commands/documents/classify';
import {
  maskDocumentIntake,
  readIntakeFacts,
  receiveDocumentIntake,
  reserveIntakeCopy,
  scanDocumentIntake,
  type IntakeFacts,
} from '../commands/documents/intake';
import { dropFileBytes } from '../commands/files/stored-bytes';
import { uploadKey } from '../files/limits';
import { storeRowFirst } from '../files/row-first';
import { sha256Hex, type FileStore } from '../ports/file-store';
import { jsonLogger, type Logger } from '../ports/logger';
import { getStoredFile, type StoredFile } from '../queries/files/file-queries';

/*
 * J7 (docs/03-roadmap-appendix/phase4.md §7.5 point 2): what the platform does with a customer's
 * WhatsApp photo or PDF once its checks are done (`messaging.media.checked`), as `system:workers`.
 * Each step is a command of the `document_filing` machine and starts from the document's recorded
 * state, so a redelivery carries on where the last one stopped and repeats nothing.
 */

export interface TakeInDeps {
  /** `system:workers` for the file's company (`documents.classify`, `files.process`). */
  principal: Principal;
  store: FileStore;
  provider: AiProvider;
  /** Draws a masked PDF's pages as JPEG pictures, in order (the web app's PDFium). */
  pdfPages: (bytes: Uint8Array, limit: number) => Promise<Uint8Array[]>;
  requestId: string;
  hosted: boolean;
  logger?: Logger;
}

export type TakeInOutcome =
  | { outcome: Exclude<DocumentIntakeReceived['outcome'], 'received' | 'already'> }
  | { outcome: 'scan_not_clean'; intakeId: string }
  /** The customer's details were removed meanwhile, so no paper is kept for them. */
  | { outcome: 'moved'; intakeId: string }
  | { outcome: 'done'; intakeId: string; state: string };

const PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** The bytes of a stored file, as its checks recorded them; a missing or changed object refuses. */
async function storedBytes(store: FileStore, file: StoredFile): Promise<Uint8Array> {
  const bytes = await store.get(file.key);
  if (bytes === undefined || sha256Hex(bytes) !== file.sha256) {
    throw new DomainError('integration_unavailable', `file ${file.id} is not in the store`);
  }
  return bytes;
}

/**
 * What the model is shown of the masked copy: a photo as it is, a PDF of masked pages as its first
 * pages drawn as pictures. Null when nothing can be drawn: the document then waits for a person.
 */
async function picturesOf(
  copy: StoredFile,
  bytes: Uint8Array,
  deps: TakeInDeps,
): Promise<ModelDocument[] | null> {
  if (copy.sanitising !== 'masked') return null;
  if (PHOTO_TYPES.has(copy.contentType)) {
    return [{ mediaType: copy.contentType as ModelDocument['mediaType'], bytes }];
  }
  if (copy.contentType !== 'application/pdf') return null;
  try {
    // Only the pages the model reads are drawn (review L3).
    const pages = await deps.pdfPages(bytes, AGENT_DEFAULTS.documents.pagesRead);
    const shown = pages.slice(0, AGENT_DEFAULTS.documents.pagesRead);
    return shown.length === 0
      ? null
      : shown.map((page) => ({ mediaType: 'image/jpeg', bytes: page }));
  } catch {
    return null;
  }
}

/** Why a paper was left "not sure" without an answer, as a code for the log. */
export type NotSureCause =
  'no_model' | 'nothing_to_show' | 'spend_cap' | 'model_unavailable' | 'copy_unreadable' | 'failed';

/** A failure as the log names it: the domain code, or `failed`. */
function causeOf(error: unknown, stage: 'copy' | 'model'): NotSureCause {
  if (error instanceof DomainError && error.code === 'rate_limited') return 'spend_cap';
  if (stage === 'copy') return 'copy_unreadable';
  if (error instanceof DomainError && error.code === 'integration_unavailable') {
    return 'model_unavailable';
  }
  return 'failed';
}

/**
 * The classifier's answer on the masked copy, or null ("not sure") with the cause: no model set up
 * here, nothing that can be shown (an unknown type or a PDF that cannot be drawn), the classifier's
 * daily cap reached, the model unavailable (a vendor outage or an open breaker), or a copy the
 * store cannot give back. The paper then waits for a person as any answer the platform cannot act
 * on does, so a failure never leaves it out of the queue or delivered again for ever (review M2).
 */
async function answerFor(
  facts: IntakeFacts,
  copy: StoredFile,
  deps: TakeInDeps,
): Promise<{ answer: DocumentClassification | null; cause: NotSureCause | null }> {
  if (!deps.provider.claudeAvailable) return { answer: null, cause: 'no_model' };
  let pictures: ModelDocument[] | null;
  try {
    pictures = await picturesOf(copy, await storedBytes(deps.store, copy), deps);
  } catch (error) {
    return { answer: null, cause: causeOf(error, 'copy') };
  }
  if (pictures === null) return { answer: null, cause: 'nothing_to_show' };
  try {
    const { answer } = await classifyPictures(deps.provider, facts.entity_id, pictures);
    return { answer, cause: null };
  } catch (error) {
    return { answer: null, cause: causeOf(error, 'model') };
  }
}

/**
 * Takes a checked WhatsApp file in for its chat's open ask, and carries it through its steps:
 * received, its scan recorded, its masked bytes copied to the project's customer's document, the
 * classifier's answer on that copy alone, then filed or left for a person.
 */
export async function takeInWhatsAppDocument(
  entityId: number,
  fileId: string,
  deps: TakeInDeps,
): Promise<TakeInOutcome> {
  const log = deps.logger ?? jsonLogger();
  const scope = { entityIds: [entityId], requestId: deps.requestId };
  const run = <T>(command: Parameters<typeof executeCommand>[2], input: unknown): Promise<T> =>
    executeCommand(deps.principal, scope, command, input, {
      hosted: deps.hosted,
      fileStore: deps.store,
    }) as Promise<T>;
  const facts = (intakeId: string) =>
    executeQuery(deps.principal, scope, (ctx) => readIntakeFacts(ctx, entityId, intakeId), {
      name: 'documents.intake.facts',
    });
  const file = (id: string) =>
    executeQuery(deps.principal, scope, (ctx) => getStoredFile(ctx, id), {
      name: 'documents.intake.file',
    });

  const received = await run<DocumentIntakeReceived>(receiveDocumentIntake, { entityId, fileId });
  if (
    received.intakeId === null ||
    (received.outcome !== 'received' && received.outcome !== 'already')
  ) {
    return {
      outcome:
        received.outcome === 'received' || received.outcome === 'already'
          ? 'no_request'
          : received.outcome,
    };
  }
  const intakeId = received.intakeId;
  let current = await facts(intakeId);

  if (current.state === 'pending') {
    await run(scanDocumentIntake, { entityId, intakeId });
    current = await facts(intakeId);
  }

  if (current.state === 'scanning') {
    if (current.scan_clean !== true) return { outcome: 'scan_not_clean', intakeId };
    const source = await file(current.source_file_id);
    if (source === undefined) throw new DomainError('not_found', `file ${fileId} is not visible`);
    const bytes = await storedBytes(deps.store, source);
    const contentType = source.contentType as Parameters<typeof uploadKey>[3];
    const copyId = newId();
    const key = uploadKey(entityId, 'customer_document', copyId, contentType);
    const stored = {
      bucket: deps.store.bucket,
      key,
      contentType,
      size: bytes.length,
      sha256: sha256Hex(bytes),
    };
    const copy = { entityId, intakeId, fileId: copyId, stored };
    const kept = await storeRowFirst({
      store: deps.store,
      key,
      bytes,
      contentType,
      reserve: async () => {
        try {
          return (await run<ReserveFileDto>(reserveIntakeCopy, copy)).reservation;
        } catch (error) {
          if (!(error instanceof DomainError)) throw error;
          // The retention rule reached the customer: no later delivery could keep the paper either.
          if (error.details?.reason !== 'customer_paper_anonymised') throw error;
          return 'refused';
        }
      },
      record: () => run(maskDocumentIntake, copy),
      // Not recorded, so never read: the copy goes for good, whatever stopped it.
      drop: (again) => run(dropFileBytes, { entityId, fileId: copyId, forGood: !again }),
      dropFailed: (error) => {
        // Its `pending` row stands, by which the hourly files sweep finds it a day later.
        log.log('warn', 'documents.intake_copy_not_dropped', {
          requestId: deps.requestId,
          intakeId,
          error,
        });
      },
    });
    if (kept.outcome === 'refused') {
      log.log('info', 'documents.intake_moved', { requestId: deps.requestId, intakeId });
      return { outcome: 'moved', intakeId };
    }
    current = await facts(intakeId);
  }

  if (current.state === 'masked' && current.classified_at === null) {
    const copyId = current.masked_file_id;
    const copy = copyId === null ? undefined : await file(copyId);
    if (copy === undefined) throw new DomainError('not_found', `intake ${intakeId} has no copy`);
    const { answer, cause } = await answerFor(current, copy, deps);
    if (cause !== null) {
      log.log('warn', 'documents.classify_not_sure', {
        requestId: deps.requestId,
        intakeId,
        cause,
      });
    }
    await run(classifyDocument, { entityId, intakeId, answer });
    current = await facts(intakeId);
  }
  log.log('info', 'documents.intake_processed', {
    requestId: deps.requestId,
    intakeId,
    state: current.state,
    reviewReason: current.review_reason,
  });
  return { outcome: 'done', intakeId, state: current.state };
}
