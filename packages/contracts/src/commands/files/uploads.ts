import { z } from 'zod';
import {
  FilePurposeSchema,
  FileSha256Schema,
  UPLOAD_FIELDS,
  StoredContentTypeSchema,
  withUploadRules,
} from '../../api/files';
import { FileRejectReasonSchema } from '../../dto/file';
import { EntityIdSchema, IdSchema } from '../../ids';
import { KNOWLEDGE_PDF_MAX_PAGES } from '../../knowledge';

/**
 * `files.upload.begin`: the fields of `POST /files/presign`, checked by its purpose's limits, and
 * the name of the store the server uploads to (`files.bucket`), which the caller never chooses.
 */
export const BeginUploadInput = withUploadRules(
  z.object({ ...UPLOAD_FIELDS, bucket: z.string().regex(/^[a-z0-9][a-z0-9.-]{1,62}$/) }).strict(),
);
export type BeginUploadInput = z.infer<typeof BeginUploadInput>;

/** A store key the app made: segments of letters, digits, dots, dashes and underscores. */
export const FileKeySchema = z
  .string()
  .max(300)
  .regex(/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*(?:\/[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*)*$/);

/**
 * `files.upload.complete`. `stored` is what the file store reported for the object (its size, and
 * the SHA-256 the store checked on upload), read by the server before the command runs; the
 * command compares it with what the upload declared.
 */
export const CompleteUploadInput = z
  .object({
    fileId: IdSchema,
    purpose: FilePurposeSchema,
    stored: z
      .object({
        size: z.number().int().min(0),
        sha256: FileSha256Schema.nullable(),
      })
      .strict(),
  })
  .strict();
export type CompleteUploadInput = z.infer<typeof CompleteUploadInput>;

/**
 * What the malware scan said: GuardDuty found no threat, or no scanner exists (a developer's
 * machine, where the worker records `not_scanned`).
 */
export const FileScanVerdictInputSchema = z.enum(['no_threats_found', 'not_scanned']);
export type FileScanVerdictInput = z.infer<typeof FileScanVerdictInputSchema>;

/** `files.file.mark_scanned` (the worker): `scanning` → `scanned` or `not_scanned`. */
export const MarkFileScannedInput = z
  .object({
    entityId: EntityIdSchema,
    fileId: IdSchema,
    verdict: FileScanVerdictInputSchema,
  })
  .strict();
export type MarkFileScannedInput = z.infer<typeof MarkFileScannedInput>;

/** What the worker did to the bytes before the file became usable. */
export const FileSanitisingSchema = z.enum([
  're_encoded',
  'pdf_checked',
  'masked',
  'sheet_checked',
  // A vault Word document opened and its text read.
  'document_checked',
  // A vault recording read as a 16-bit WAV and its length checked.
  'audio_checked',
  // A customer's voice note, sound or video read as the container its type names.
  'recording_checked',
]);
export type FileSanitising = z.infer<typeof FileSanitisingSchema>;

/**
 * `files.file.mark_ready` (the worker): the checked copy, which may sit under a new key with a new
 * size and checksum (a re-encoded image, a masked photo), and what was done to it.
 */
export const MarkFileReadyInput = z
  .object({
    entityId: EntityIdSchema,
    fileId: IdSchema,
    sanitising: FileSanitisingSchema,
    stored: z
      .object({
        key: FileKeySchema,
        contentType: StoredContentTypeSchema,
        size: z.number().int().min(1),
        sha256: FileSha256Schema,
      })
      .strict(),
    /** Numbers and codes covered by the masking step; 0 when nothing was masked. */
    regionsMasked: z.number().int().min(0).max(1000).default(0),
    /**
     * J3: the last four digits of each Aadhaar and bank account number the masking step hid on a
     * customer document, in reading order, which its filing keeps as the identity document's
     * (SECURITY §5). Never more than four digits of any number.
     */
    lastFour: z
      .object({
        aadhaar: z.array(z.string().regex(/^[0-9]{4}$/)).max(12),
        bankAccount: z.array(z.string().regex(/^[0-9]{4}$/)).max(12),
      })
      .strict()
      .optional(),
  })
  .strict();
export type MarkFileReadyInput = z.infer<typeof MarkFileReadyInput>;

/**
 * `files.file.continue_check` (the worker): a vault PDF is masked one page per delivery, so after
 * a page is kept the worker sends the file's checks on to the next one. `maskedPages` is how many
 * pages are kept so far; it rides on the event so a delivery for a page already done is left alone.
 */
export const ContinueFileCheckInput = z
  .object({
    entityId: EntityIdSchema,
    fileId: IdSchema,
    maskedPages: z.number().int().min(1).max(KNOWLEDGE_PDF_MAX_PAGES),
  })
  .strict();
export type ContinueFileCheckInput = z.infer<typeof ContinueFileCheckInput>;

/**
 * `files.file.reject` (the worker). `scanStatus` is the scanner's own code, kept for the record
 * (`GuardDutyMalwareScanStatus`), never shown to a person.
 */
export const RejectFileInput = z
  .object({
    entityId: EntityIdSchema,
    fileId: IdSchema,
    reason: FileRejectReasonSchema,
    scanStatus: z
      .string()
      .regex(/^[A-Z_]{1,40}$/)
      .optional(),
  })
  .strict();
export type RejectFileInput = z.infer<typeof RejectFileInput>;

/**
 * `files.file.recheck` (an Executive, from Integration health): the checks run again for every
 * file still waiting for them that has not moved for this many minutes, so a file left in
 * `scanning` (the checks were not yet switched on, or a delivery gave up) is not uploaded again.
 */
export const RecheckFilesInput = z
  .object({ olderThanMinutes: z.number().int().min(0).max(1440).default(10) })
  .strict();
export type RecheckFilesInput = z.infer<typeof RecheckFilesInput>;

/**
 * `files.upload.sweep` (the worker, on a schedule): uploads still `pending` this many minutes
 * after they began never completed (the upload address lasts 15 minutes), so each is refused as
 * abandoned and whatever bytes landed are deleted.
 */
export const SweepUploadsInput = z
  .object({ olderThanMinutes: z.number().int().min(60).max(10080).default(1440) })
  .strict();
export type SweepUploadsInput = z.infer<typeof SweepUploadsInput>;

/** The most abandoned uploads one sweep refuses; the next run takes the rest. */
export const SWEEP_UPLOADS_LIMIT = 500;

/** The uploads one sweep refused, whose bytes the worker then deletes (`files.file.drop_bytes`). */
export const SweepUploadsDto = z
  .object({
    abandoned: z.number().int().min(0).max(SWEEP_UPLOADS_LIMIT),
    fileIds: z.array(IdSchema).max(SWEEP_UPLOADS_LIMIT),
  })
  .strict();
export type SweepUploadsDto = z.infer<typeof SweepUploadsDto>;

/** The most files one call sends back to their checks; call again for more. */
export const RECHECK_FILES_LIMIT = 500;

export const RecheckFilesDto = z
  .object({ requeued: z.number().int().min(0).max(RECHECK_FILES_LIMIT) })
  .strict();
export type RecheckFilesDto = z.infer<typeof RecheckFilesDto>;
