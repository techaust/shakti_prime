import { z } from 'zod';
import { FileNameSchema, FileSha256Schema } from '../../api/files';
import { EntityIdSchema, IdSchema } from '../../ids';
import { FileKeySchema } from '../files/uploads';

/**
 * Printed documents (ADR 0009, docs/03-roadmap-appendix/phase1.md §6.4). A command that issues a document emits
 * `print.document.requested`; the render worker loads the document, renders its template with
 * Chromium, records the PDF with `files.document.record` and attaches it to the document.
 */

/**
 * The purposes a rendered PDF is stored under: a quote, a company's proof page, a sheet of QR
 * labels (Q1; the labels of a dispatch's packages under their own), a purchase order (U2), or a
 * proforma (FN1).
 */
export const RENDERED_FILE_PURPOSES = [
  'quote_pdf',
  'print_proof',
  'label_sheet',
  'package_label_sheet',
  'purchase_order_pdf',
  'proforma_pdf',
  // HP1: a role's one-page guide.
  'role_guide',
  // D2: a dispatch's delivery challan.
  'challan_pdf',
  // J11: a project's handover kit.
  'handover_kit_pdf',
  // J10: a PM Surya Ghar gate's DISCOM pack.
  'discom_pack_pdf',
] as const;
export const RenderedFilePurposeSchema = z.enum(RENDERED_FILE_PURPOSES);
export type RenderedFilePurpose = z.infer<typeof RenderedFilePurposeSchema>;

/**
 * `files.document.record` (the render worker, `files.process`): a PDF the worker rendered from
 * the BOS's own template and stored under `key`. It is recorded `ready` with no checks, since no
 * person's file is in it. `fileId` is chosen by the worker from the job, so a repeated delivery
 * records the same file once.
 */
export const RecordRenderedFileInput = z
  .object({
    entityId: EntityIdSchema,
    fileId: IdSchema,
    purpose: RenderedFilePurposeSchema,
    bucket: z.string().regex(/^[a-z0-9][a-z0-9.-]{1,62}$/),
    key: FileKeySchema,
    name: FileNameSchema,
    size: z.number().int().min(1),
    sha256: FileSha256Schema,
    /**
     * The version the print job asked for, kept with the file: which role's guide it is, or a
     * purchase order's copy. None for a sheet of labels.
     */
    documentVersion: z.number().int().min(1).optional(),
    /**
     * The row alone, `pending`, before the bytes are stored, so that no stored bytes are ever
     * without one. The same call without it records the file `ready`; until then nobody can open
     * it, and a day later the hourly files sweep refuses it and deletes whatever bytes landed
     * (`files.upload.sweep`).
     */
    awaitingBytes: z.literal(true).optional(),
    /**
     * The quote a quote's PDF is attached to, in the same transaction that makes it ready
     * (`sales.quote.pdf.attach`): no ready copy ever stands that its quote does not name, since an
     * erasure finds it by the quote.
     */
    quoteId: IdSchema.optional(),
    /**
     * With `quoteId`: what `app.quote_erasure_mark()` said before the quote was read for the print,
     * so a customer erased since is seen when the paper is attached.
     */
    erasureSeen: z.string().min(1).max(40).optional(),
  })
  .strict()
  .refine(
    (input) =>
      (input.quoteId === undefined) === (input.erasureSeen === undefined) &&
      (input.quoteId === undefined || input.purpose === 'quote_pdf'),
    { path: ['quoteId'] },
  );
export type RecordRenderedFileInput = z.infer<typeof RecordRenderedFileInput>;

/**
 * The rendered purposes whose earlier files are retired when a new one is recorded: a company's
 * proof page prints its bank account in full, so an earlier page would keep a replaced account
 * readable (P4 review L10); a role's guide is printed again only once it changed, so an earlier
 * edition of the same guide is out of date.
 */
export const RETIRED_ON_REPRINT = ['print_proof', 'role_guide'] as const;

/** At most this many earlier files are retired by one call. */
export const RETIRE_RENDERED_LIMIT = 100;

/**
 * `files.document.retire` (the render worker, `files.process`): after `keepFileId` is recorded,
 * the company's other ready files of `purpose` are refused as replaced (`file_replaced`). The
 * answer names each one's key, so the worker deletes its bytes. A guide names its version, which
 * says whose guide it is, so the other roles' guides stay.
 */
export const RetireRenderedFilesInput = z
  .object({
    entityId: EntityIdSchema,
    purpose: z.enum(RETIRED_ON_REPRINT),
    keepFileId: IdSchema,
    documentVersion: z.number().int().min(1).optional(),
  })
  .strict()
  .refine((input) => (input.purpose === 'role_guide') === (input.documentVersion !== undefined), {
    path: ['documentVersion'],
  });
export type RetireRenderedFilesInput = z.infer<typeof RetireRenderedFilesInput>;

export const RetireRenderedFilesDto = z
  .object({
    retired: z.number().int().min(0).max(RETIRE_RENDERED_LIMIT),
    keys: z.array(FileKeySchema).max(RETIRE_RENDERED_LIMIT),
  })
  .strict();
export type RetireRenderedFilesDto = z.infer<typeof RetireRenderedFilesDto>;

/** The most retired files the files sweep deletes again in one company; the next run takes the rest. */
export const RETIRED_FILES_SWEEP_LIMIT = 100;

/** A file whose bytes the files sweep deletes, retired or a package label's, as the worker reads it. */
export const RetiredFileDueDto = z
  .object({
    fileId: IdSchema,
    entityId: EntityIdSchema,
    bucket: z.string().min(1),
    key: FileKeySchema,
  })
  .strict();
export type RetiredFileDueDto = z.infer<typeof RetiredFileDueDto>;

/**
 * `files.document.record_deleted` (the files sweep, `files.process`): the retired files of one
 * company whose bytes the worker deleted from the store; `before` is the sweep's cut-off, checked
 * again.
 */
export const RecordRetiredFilesDeletedInput = z
  .object({
    entityId: EntityIdSchema,
    fileIds: z.array(IdSchema).min(1).max(RETIRED_FILES_SWEEP_LIMIT),
    before: z.iso.datetime(),
  })
  .strict();
export type RecordRetiredFilesDeletedInput = z.infer<typeof RecordRetiredFilesDeletedInput>;

export const RetiredFilesDeletedDto = z
  .object({ deleted: z.number().int().min(0).max(RETIRED_FILES_SWEEP_LIMIT) })
  .strict();
export type RetiredFilesDeletedDto = z.infer<typeof RetiredFilesDeletedDto>;

/** The most package label files the files sweep deletes in one company; the next run takes the rest. */
export const PACKAGE_LABELS_SWEEP_LIMIT = 100;

/**
 * `files.package_label.expire` (the files sweep, `files.process`): the package label files of one
 * company past their days whose bytes the worker deleted from the store; `before` is the sweep's
 * cut-off, checked again beside the database's own 30 days.
 */
export const ExpirePackageLabelsInput = z
  .object({
    entityId: EntityIdSchema,
    fileIds: z.array(IdSchema).min(1).max(PACKAGE_LABELS_SWEEP_LIMIT),
    before: z.iso.datetime(),
  })
  .strict();
export type ExpirePackageLabelsInput = z.infer<typeof ExpirePackageLabelsInput>;

export const PackageLabelsExpiredDto = z
  .object({ deleted: z.number().int().min(0).max(PACKAGE_LABELS_SWEEP_LIMIT) })
  .strict();
export type PackageLabelsExpiredDto = z.infer<typeof PackageLabelsExpiredDto>;

/**
 * `print.proof.request`: an Executive asks for a one-page proof of a company's letterhead, logo,
 * address, GSTIN and bank details, rendered by the same worker as every document.
 */
export const RequestPrintProofInput = z.object({ entityId: EntityIdSchema }).strict();
export type RequestPrintProofInput = z.infer<typeof RequestPrintProofInput>;

/** The proof's id, which is also the id of its file once the worker has stored it. */
export const PrintProofDto = z
  .object({ proofId: IdSchema, entityId: EntityIdSchema, requestedAt: z.iso.datetime() })
  .strict();
export type PrintProofDto = z.infer<typeof PrintProofDto>;
