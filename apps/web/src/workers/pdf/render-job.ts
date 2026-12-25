import {
  DomainError,
  hasGrant,
  PO_PDF_AS_APPROVED,
  type LabelKind,
  type PdfRenderJob,
  type Principal,
  type RenderedFilePurpose,
} from '@shakti/contracts';
import {
  dropFileBytes,
  executeCommand,
  executeQuery,
  getStoredFile,
  markMayStillGo,
  recordRenderedFile,
  sha256Hex,
  storeRowFirst,
  uploadKey,
  type FieldCipher,
  type FileStore,
  type Logger,
} from '@shakti/domain';
import { logger as appLogger } from '../../log';
import {
  documentType,
  printLabelSheet,
  type AttachContext,
  type DocumentTarget,
  type LabelsTarget,
  type LoadContext,
  type ReadContext,
  type RecordedWith,
  type RegisteredDocument,
} from '../../print/documents';
import { istDay } from '../../screens/ist';
import { pageCount, type PrintRenderer } from '../../print/renderer';
import type { PurchaseOrderMailDeps } from '../procurement-mail';

/** What a render job is given: the worker principal of its company and the runtime's ports. */
export interface RenderDeps {
  /** `system:workers` for the job's company (`files.process`), never a person. */
  principal: Principal;
  requestId: string;
  store: FileStore;
  cipher: FieldCipher | undefined;
  /** The warm renderer of this process; opened on first use. */
  renderer: () => Promise<PrintRenderer>;
  hosted: boolean;
  now?: () => Date;
  logger?: Logger;
  /** The purchase order mailer's ports (U2); the worker's own when not given (tests give theirs). */
  mail?: PurchaseOrderMailDeps;
}

/** What a job stored; no page and no byte when it was outdated and printed nothing. */
export interface RenderOutcome {
  fileId: string;
  pages: number;
  bytes: number;
}

/**
 * A file already recorded for the job: a delivery that ran again answers it unchanged. A proof
 * page a newer one retired (`file_replaced`) is done for good: printing it again would put its
 * bank account back in the store under a record that can never be served. So is a role's guide a
 * changed one replaced. A sheet of package labels deleted after its days keeps the status `ready`
 * (`files.package_label.expire`), so its job, however late, prints and stores nothing either; nor
 * does the job of a sheet the sweep refused because its bytes were never recorded within a day,
 * while any other paper refused so is printed again: its id may be worked out from its record, and
 * nobody could ever open that record's paper otherwise. A file deleted while it waited (an erasure)
 * is done for good. A recorded paper whose bytes are not in the store any more is no paper: the job
 * prints it again, under the same file.
 */
async function recorded(
  deps: RenderDeps,
  scope: { entityIds: number[]; requestId: string },
  fileId: string,
): Promise<{ outcome: RenderOutcome; retired: boolean } | undefined> {
  const file = await executeQuery(deps.principal, scope, (ctx) => getStoredFile(ctx, fileId), {
    name: 'print.render.recorded',
  });
  const refused =
    file?.status === 'rejected' &&
    (file.rejectReason === 'file_replaced' ||
      (file.rejectReason === 'file_upload_abandoned' && file.purpose === 'package_label_sheet'));
  const deleted = file !== undefined && file.status !== 'ready' && file.deletedAt !== null;
  if (file !== undefined && (refused || deleted)) {
    return { outcome: { fileId, pages: 1, bytes: file.size }, retired: true };
  }
  if (file?.status !== 'ready') return undefined;
  const bytes = await deps.store.get(file.key);
  if (bytes === undefined && file.deletedAt === null) return undefined;
  const pages = bytes === undefined ? 1 : pageCount(bytes);
  return { outcome: { fileId, pages, bytes: file.size }, retired: false };
}

/** What a job prints: its file's purpose and id, how it prints, and the record it attaches to. */
interface RenderPlan {
  purpose: RenderedFilePurpose;
  fileId: string;
  /** A document's version, recorded with its file. */
  documentVersion?: number;
  /** What the job's log line names besides its file. */
  logged: Record<string, string | number>;
  /** Whether the file asked for is one this app no longer prints (`DocumentType.outdated`). */
  outdated?: (ctx: ReadContext) => Promise<boolean>;
  print: (
    ctx: LoadContext,
    renderer: () => Promise<PrintRenderer>,
  ) => Promise<{ pdf: Buffer; fileName: string; logged?: Record<string, string | number> }>;
  /** What the record takes the file with, read before the document (`DocumentType.recordedWith`). */
  recordedWith?: (ctx: ReadContext) => Promise<RecordedWith>;
  attach?: (fileId: string, ctx: AttachContext) => Promise<void>;
}

/** A document's plan, by its registered type; a type no loader prints is refused for good. */
function documentPlan(job: PdfRenderJob, target: DocumentTarget): RenderPlan {
  const registered: RegisteredDocument | undefined = documentType(target.documentType);
  if (registered === undefined) {
    throw new DomainError('not_found', `no loader prints ${target.documentType}`, {
      reason: 'document_type_unknown',
    });
  }
  const { attach, outdated, recordedWith } = registered;
  return {
    purpose: registered.purpose,
    fileId: registered.fileId(job, target),
    documentVersion: target.version,
    logged: { documentType: target.documentType },
    print: async (ctx, renderer) => {
      const { document, fileName } = await registered.print(target, ctx);
      const pdf = await (await renderer()).renderPdf(document.html, document.options);
      return { pdf, fileName };
    },
    ...(outdated === undefined ? {} : { outdated: (ctx: ReadContext) => outdated(target, ctx) }),
    ...(recordedWith === undefined
      ? {}
      : { recordedWith: (ctx: ReadContext) => recordedWith(target, ctx) }),
    ...(attach === undefined
      ? {}
      : { attach: (fileId: string, ctx: AttachContext) => attach(target, fileId, ctx) }),
  };
}

/**
 * The file purpose of a sheet by what it labels. A package's label names the customer and the
 * place, so its file has a purpose of its own, which the hourly files sweep deletes after 30 days;
 * a new kind of label does not compile until someone chooses.
 */
const LABEL_PURPOSES: Readonly<Record<LabelKind, RenderedFilePurpose>> = {
  serial: 'label_sheet',
  bin: 'label_sheet',
  package: 'package_label_sheet',
};

/** A sheet of labels' plan (Q1): one label per page at the stock size, under the sheet's id. */
function labelsPlan(target: LabelsTarget): RenderPlan {
  return {
    purpose: LABEL_PURPOSES[target.labelKind],
    fileId: target.sheetId,
    logged: { labelKind: target.labelKind, size: target.size },
    print: async (ctx, renderer) => {
      const sheet = await printLabelSheet(target, ctx);
      const pdf = await (await renderer()).renderLabel(sheet.html, sheet.size);
      return { pdf, fileName: sheet.fileName, logged: { labels: sheet.count } };
    },
  };
}

/** A purchase order sent by email (U2): `kind: 'purchase_order_mail'` of `PdfRenderJob`. */
type PurchaseOrderMailTarget = Extract<PdfRenderJob['target'], { kind: 'purchase_order_mail' }>;

/**
 * A purchase order sent by email (U2, review R2): its PDF as approved, printed as the document is
 * (or found stored, as every job's file is), then mailed with the stored file as the last step
 * (`mailPurchaseOrder`), which never throws for a mail that did not go.
 */
function purchaseOrderMailPlan(
  job: PdfRenderJob,
  target: PurchaseOrderMailTarget,
  deps: RenderDeps,
): RenderPlan {
  const document = documentPlan(job, {
    kind: 'document',
    documentType: 'purchase_order',
    documentId: target.purchaseOrderId,
    version: PO_PDF_AS_APPROVED,
  });
  return {
    ...document,
    logged: { ...document.logged, mail: 1 },
    attach: async (fileId, ctx) => {
      const { mailPurchaseOrder, purchaseOrderMailDeps } = await import('../procurement-mail');
      await mailPurchaseOrder(
        {
          eventId: job.eventId,
          entityId: job.entityId,
          purchaseOrderId: target.purchaseOrderId,
          vendorContactId: target.vendorContactId,
          sentBy: target.sentBy,
          fileId,
        },
        ctx.requestId,
        deps.mail ?? purchaseOrderMailDeps(ctx.principal, ctx.requestId, ctx.store),
      );
    },
  };
}

/**
 * Renders one document or one sheet of labels (ADR 0009, docs/03-roadmap-appendix/phase1.md
 * §6.4, phase3.md §7.4), or a purchase order sent by email and then mails it (§7.2), as the worker
 * principal of the job's company: its registered type loads
 * it, its template is printed by Chromium (A4 for a document, the label stock's size for labels),
 * the PDF is stored under its purpose and file id, its row first (`storeRowFirst()`, whose comment
 * says what each step leaves behind), and recorded `ready` with `files.document.record`, a quote's
 * PDF attached to its quote in that same step, any other then attached to its record where the type
 * has one. A job whose file is recorded already answers that file, so a repeated
 * delivery renders nothing, and so does a job whose file this app no longer prints (a guide's
 * edition of another release, the challan of a dispatch cancelled meanwhile), which is done with nothing stored. A type or label kind no loader prints is refused for good
 * (`not_found`); every other failure is retried by the queue and ends as the event's dead letter.
 */
export async function renderPdfJob(job: PdfRenderJob, deps: RenderDeps): Promise<RenderOutcome> {
  const log = deps.logger ?? appLogger;
  const started = Date.now();
  const target = job.target;
  const plan =
    target.kind === 'document'
      ? documentPlan(job, target)
      : target.kind === 'labels'
        ? labelsPlan(target)
        : purchaseOrderMailPlan(job, target, deps);
  // Only the worker principal prints: nothing is loaded, rendered or stored for anyone else (the
  // record command refuses them too).
  if (!hasGrant(deps.principal.permissions, 'files.process', 'entity')) {
    throw new DomainError('forbidden', 'printing a document needs files.process');
  }
  if (!deps.principal.entityIds.includes(job.entityId) || deps.principal.entityIds.length !== 1) {
    throw new DomainError('forbidden', 'the worker acts for the job’s company alone');
  }
  const scope = { entityIds: [job.entityId], requestId: deps.requestId };
  const fileId = plan.fileId;
  const attachTo = {
    principal: deps.principal,
    entityId: job.entityId,
    requestId: deps.requestId,
    hosted: deps.hosted,
    store: deps.store,
    logger: log,
  };
  const done = await recorded(deps, scope, fileId);
  if (done?.retired === true) {
    log.log('info', 'print.retired', { requestId: deps.requestId, eventId: job.eventId, fileId });
    return done.outcome;
  }
  if (done !== undefined) {
    // A delivery that ran again: the file stands; attaching it again changes nothing.
    await plan.attach?.(fileId, attachTo);
    return done.outcome;
  }
  if ((await plan.outdated?.(attachTo)) === true) {
    log.log('info', 'print.outdated', { requestId: deps.requestId, eventId: job.eventId, fileId });
    return { fileId, pages: 0, bytes: 0 };
  }

  // Before the document is read: an erasure from here on is seen when the paper is recorded.
  const recordedWith = await plan.recordedWith?.(attachTo);
  const now = (deps.now ?? (() => new Date()))();
  const printed = await plan.print(
    {
      principal: deps.principal,
      entityId: job.entityId,
      requestId: deps.requestId,
      store: deps.store,
      cipher: deps.cipher,
      today: istDay(now),
    },
    deps.renderer,
  );

  const key = uploadKey(job.entityId, plan.purpose, fileId, 'application/pdf');
  const options = { hosted: deps.hosted, fileStore: deps.store };
  const record = (bytes: Uint8Array, awaitingBytes?: true) =>
    executeCommand(
      deps.principal,
      scope,
      recordRenderedFile,
      {
        entityId: job.entityId,
        fileId,
        purpose: plan.purpose,
        bucket: deps.store.bucket,
        key,
        name: printed.fileName,
        size: bytes.length,
        sha256: sha256Hex(bytes),
        ...(plan.documentVersion === undefined ? {} : { documentVersion: plan.documentVersion }),
        ...recordedWith,
        ...(awaitingBytes === undefined ? {} : { awaitingBytes }),
      },
      options,
    );
  const result = await storeRowFirst({
    store: deps.store,
    key,
    bytes: printed.pdf,
    contentType: 'application/pdf',
    reserve: async () => {
      const { status } = await record(printed.pdf, true);
      if (status === 'pending') return 'reserved';
      return status === 'ready' ? 'recorded' : 'refused';
    },
    record,
    drop: () =>
      executeCommand(
        deps.principal,
        scope,
        dropFileBytes,
        { entityId: job.entityId, fileId },
        options,
      ),
    dropFailed: async (error) => {
      // Its `pending` row stands, by which the hourly files sweep finds it a day later.
      log.log('warn', 'print.unrecorded_kept', { requestId: deps.requestId, fileId, error });
      await markMayStillGo(deps.principal, scope, { entityId: job.entityId, fileId }, log);
    },
  });
  if (result.outcome === 'refused') {
    log.log('info', 'print.retired', { requestId: deps.requestId, eventId: job.eventId, fileId });
    return { fileId, pages: 0, bytes: 0 };
  }
  // Another run of this job finished it meanwhile: this one attaches it as a repeat does.
  const stored = result.outcome === 'stored' ? result.bytes : printed.pdf;
  if (result.outcome === 'recorded' || recordedWith === undefined) {
    await plan.attach?.(fileId, attachTo);
  }
  const outcome = { fileId, pages: pageCount(stored), bytes: stored.length };
  log.log('info', 'print.rendered', {
    requestId: deps.requestId,
    eventId: job.eventId,
    ...plan.logged,
    ...printed.logged,
    fileId,
    pages: outcome.pages,
    bytes: outcome.bytes,
    durationMs: Date.now() - started,
  });
  return outcome;
}
