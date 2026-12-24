import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../ids';
import { FileStatusSchema } from '../imports/enums';

/**
 * Uploads (docs/06-api.md §3.2, docs/04-architecture.md §9). File bytes never pass through the API: the
 * caller asks for a 15-minute pre-signed PUT, uploads to the file store, then marks the file
 * complete, which starts the checks (malware scan, re-encoding, PDF check and, for vault photos,
 * the OCR masking) that must pass before the file is `ready`.
 */

export const FILE_PURPOSES = [
  'job_photo',
  'survey_photo',
  'qc_photo',
  'receipt',
  'signature',
  'selfie',
  'customer_document',
  // An import file (docs/03-roadmap-appendix/backend-weeks-3-5.md §8); stored by the import screen's upload.
  'import',
  // A quote's rendered PDF, and the copy the customer signed (Phase 1 accepts a quote by it).
  'quote_pdf',
  'signed_quote',
  // A company's logo and letterhead, printed on its documents.
  'entity_logo',
  'letterhead',
  // A company's proof page, rendered to check its letterhead, logo and bank details in print.
  'print_proof',
  // A Knowledge Vault document (K1).
  'knowledge',
  // The evidence of a customer's consent (a signed form, a photo of it).
  'consent_evidence',
  // A provider call's recording, copied from the provider by the platform (T3); played only through
  // `calls.recording.play`, never opened as a file.
  'call_recording',
  // A photo, PDF, voice note, video or sticker a customer sent on WhatsApp, read with its thread (docs/03-roadmap-appendix/phase2.md §6.1).
  'whatsapp_media',
  // A recorded call's transcript, masked before it is stored by the Caller Co-pilot's worker and
  // read with its call's lead (docs/03-roadmap-appendix/phase2.md §7.3).
  'call_transcript',
  // U1: a supplier's quote document, read only with procurement.rate.read
  // (docs/03-roadmap-appendix/phase3.md §6.3).
  'vendor_quote',
  // Q1: a sheet of serials' or bins' QR labels the render worker printed
  // (docs/03-roadmap-appendix/phase3.md §7.4).
  'label_sheet',
  // The labels of a dispatch's packages, which name the customer and the place: stored under a
  // purpose of their own because their files are deleted 30 days after they were printed.
  'package_label_sheet',
  // U2: a purchase order's PDF the render worker printed with its rates, read only with
  // procurement.rate.read (docs/03-roadmap-appendix/phase3.md §7.2).
  'purchase_order_pdf',
  // FN1: a proforma's PDF, rendered by the platform and read with the proforma
  // (docs/03-roadmap-appendix/phase5.md §6.1).
  'proforma_pdf',
  // HP1: a role's one-page guide the render worker printed, read by anyone of the company.
  'role_guide',
  // DP1: the export of a person's records for their access request, a ZIP the worker builds; read
  // only with privacy.read, through its request, until it expires.
  'privacy_export',
  // F4: a check-in's selfie, kept 90 days and read by the person and HR alone; an expense line's
  // receipt, read by the person who claims (docs/03-roadmap-appendix/phase4.md §8.5).
  'attendance_selfie',
  'expense_receipt',
  // D2: the photo of a dispatch's material at the site, taken by whoever records its arrival, and
  // the delivery challan's PDF the render worker printed (docs/03-roadmap-appendix/phase3.md §8.1).
  'arrival_photo',
  'challan_pdf',
  // J11: a project's handover kit the render worker printed, read with its handover
  // (docs/03-roadmap-appendix/phase4.md §9.1).
  'handover_kit_pdf',
  // J10: a PM Surya Ghar gate's DISCOM pack the render worker printed, read only with its pack
  // (docs/03-roadmap-appendix/phase4.md §8.3).
  'discom_pack_pdf',
  // HR4: a company's month of salary inputs for the CA, a workbook the BOS makes and records
  // itself, read only with hr.export (docs/03-roadmap-appendix/phase5.md §9.1).
  'salary_sheet',
] as const;
export const FilePurposeSchema = z.enum(FILE_PURPOSES);
export type FilePurpose = z.infer<typeof FilePurposeSchema>;

export const UPLOAD_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  // An import file (`import`): a CSV or an Excel workbook; a Knowledge Vault file may be a workbook.
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  // A Knowledge Vault file (`knowledge`) may be a Word document.
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  // A Knowledge Vault recording (`knowledge`, K3): a WAV of 16-bit PCM. MP3, M4A and OGG would need
  // a decoder, which the BOS does not have, so they are refused with a sentence that asks for a WAV.
  'audio/wav',
] as const;
export const UploadContentTypeSchema = z.enum(UPLOAD_CONTENT_TYPES);
export type UploadContentType = z.infer<typeof UploadContentTypeSchema>;

/** 15 MB: a compressed phone photo is well under it; a scanned PDF fits; an import file is 10 MB at most. */
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

/**
 * 25 MB: a vault recording (docs/03-roadmap-appendix/phase2.md §6.4). A 16-bit WAV is not
 * compressed, so this size, not the 30-minute limit, is what bounds its length: about 13 minutes
 * of mono speech at 16 kHz, or 26 at 8 kHz. The largest upload of any kind.
 */
export const MAX_AUDIO_UPLOAD_BYTES = 25 * 1024 * 1024;

/** The longest vault recording, checked when it is uploaded and again when it is read. */
export const MAX_AUDIO_MS = 30 * 60 * 1000;

/**
 * The sounds and videos the WhatsApp Cloud API delivers (a voice note is an Ogg of Opus), beside the
 * photos, stickers and PDFs above: kept from a customer's message by the platform and never taken as
 * an upload, so `UPLOAD_CONTENT_TYPES` leaves them out.
 */
export const WHATSAPP_SOUND_TYPES = [
  'audio/aac',
  'audio/amr',
  'audio/mpeg',
  'audio/mp4',
  'audio/ogg',
] as const;
export const WHATSAPP_RECORDING_TYPES = [
  ...WHATSAPP_SOUND_TYPES,
  'video/mp4',
  'video/3gpp',
] as const;
export type WhatsAppRecordingType = (typeof WHATSAPP_RECORDING_TYPES)[number];

/** 16 MB: the most WhatsApp carries as a sound or a video. */
export const MAX_WHATSAPP_RECORDING_BYTES = 16 * 1024 * 1024;

/** The type of a file the store keeps through the checks: an upload's, or a customer's recording. */
export const StoredContentTypeSchema = z.enum([
  ...UPLOAD_CONTENT_TYPES,
  ...WHATSAPP_RECORDING_TYPES,
]);
export type StoredContentType = z.infer<typeof StoredContentTypeSchema>;

/** A file's SHA-256 as lowercase hex, as `files.sha256` stores it. */
export const FileSha256Schema = z.string().regex(/^[0-9a-f]{64}$/);

/**
 * The name a person's file carried, shown back to them: no folder, no control characters, at most
 * 200 characters (`files_name_length_check`).
 */
export const FileNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine(
    (name) =>
      !Array.from({ length: name.length }, (_, i) => name.charCodeAt(i)).some(
        // A slash, a backslash, or a control character.
        (code) => code === 0x2f || code === 0x5c || code < 0x20 || code === 0x7f,
      ),
    { error: 'a file name has no folder and no control characters' },
  );

/**
 * F3 (FLD-01): the purposes of the photos the field app takes at a site, which may carry the place
 * and time the phone read when the photo was taken (`files.captured_*`).
 */
export const FIELD_PHOTO_PURPOSES = [
  'survey_photo',
  'qc_photo',
  'arrival_photo',
  'signature',
] as const satisfies readonly FilePurpose[];
export type FieldPhotoPurpose = (typeof FIELD_PHOTO_PURPOSES)[number];

/**
 * When and where a field photo was taken, as the phone read them: its own clock and position,
 * never checked against anything. A photo taken with location off, or with no fix, carries its
 * time and no position.
 */
export const UploadCaptureSchema = z
  .object({
    at: z.iso.datetime(),
    lat: z.number().min(-90).max(90).nullable(),
    lng: z.number().min(-180).max(180).nullable(),
    /** How far off the position may be, in metres, as the phone reported it. */
    accuracyM: z.number().min(0).max(100_000).nullable(),
  })
  .strict()
  .refine((c) => (c.lat === null) === (c.lng === null), {
    error: 'a position has both its latitude and its longitude',
    path: ['lng'],
  })
  .refine((c) => c.lat !== null || c.accuracyM === null, {
    error: 'no accuracy without a position',
    path: ['accuracyM'],
  });
export type UploadCapture = z.infer<typeof UploadCaptureSchema>;

/** The place and time of a field photo as its DTOs carry it: null fields when none was read. */
export const PhotoCaptureDto = z
  .object({
    capturedAt: z.iso.datetime().nullable(),
    lat: z.number().min(-90).max(90).nullable(),
    lng: z.number().min(-180).max(180).nullable(),
    accuracyM: z.number().min(0).nullable(),
  })
  .strict();
export type PhotoCaptureDto = z.infer<typeof PhotoCaptureDto>;

/** The fields an upload declares before any byte is sent. */
export const UPLOAD_FIELDS = {
  entityId: EntityIdSchema,
  purpose: FilePurposeSchema,
  name: FileNameSchema,
  contentType: UploadContentTypeSchema,
  // The largest upload of any kind; each purpose and type has its own limit (`UPLOAD_LIMITS`).
  size: z.number().int().min(1).max(MAX_AUDIO_UPLOAD_BYTES),
  sha256: FileSha256Schema,
  /**
   * J3: the customer a customer document is uploaded for (`files.account_id`), which the document
   * may be filed against and no other; given for that purpose alone.
   */
  accountId: IdSchema.optional(),
  /** F3: when and where a field photo was taken (`FIELD_PHOTO_PURPOSES` only). */
  capture: UploadCaptureSchema.optional(),
};

/** The most bytes an upload of a type may have: a recording more than any other file. */
export function maxUploadBytes(contentType: string): number {
  return contentType === 'audio/wav' ? MAX_AUDIO_UPLOAD_BYTES : MAX_UPLOAD_BYTES;
}

/** The rules every upload keeps, whichever door it comes through. */
export function withUploadRules<
  T extends z.ZodType<{
    purpose: FilePurpose;
    contentType: string;
    size: number;
    accountId?: string | undefined;
    capture?: UploadCapture | undefined;
  }>,
>(schema: T): T {
  return schema
    .refine(
      (v) =>
        v.capture === undefined ||
        (FIELD_PHOTO_PURPOSES as readonly FilePurpose[]).includes(v.purpose),
      { error: 'only a field photo carries its place and time', path: ['capture'] },
    )
    .refine((v) => (v.purpose === 'customer_document') === (v.accountId !== undefined), {
      error: 'a customer document names its customer, and no other file does',
      path: ['accountId'],
    })
    .refine((v) => v.size <= maxUploadBytes(v.contentType), {
      error: 'the file is larger than its type may be',
      path: ['size'],
    })
    .refine((v) => v.purpose !== 'signature' || v.contentType === 'image/png', {
      error: 'a signature is a PNG',
      path: ['contentType'],
    })
    .refine((v) => v.purpose !== 'attendance_selfie' || v.contentType.startsWith('image/'), {
      error: 'a selfie is a photo',
      path: ['contentType'],
    })
    .refine(
      (v) =>
        v.purpose !== 'import' ||
        v.contentType === 'text/csv' ||
        v.contentType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      { error: 'an import file is a CSV or a workbook', path: ['contentType'] },
    )
    .refine((v) => v.contentType !== 'text/csv' || v.purpose === 'import', {
      error: 'a CSV is an import file',
      path: ['contentType'],
    })
    .refine(
      (v) =>
        v.contentType !== 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
        v.purpose === 'import' ||
        v.purpose === 'knowledge',
      { error: 'a workbook is an import file or a vault file', path: ['contentType'] },
    )
    .refine(
      (v) =>
        v.contentType !==
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        v.purpose === 'knowledge',
      { error: 'a Word document is a vault file', path: ['contentType'] },
    )
    .refine((v) => v.contentType !== 'audio/wav' || v.purpose === 'knowledge', {
      error: 'a recording is a vault file',
      path: ['contentType'],
    });
}

/**
 * `POST /files/presign`. The SHA-256 is bound into the upload's signature, so the store refuses
 * any other bytes; the caller computes it before asking.
 */
export const FilePresignRequest = withUploadRules(z.object(UPLOAD_FIELDS).strict());
export type FilePresignRequest = z.infer<typeof FilePresignRequest>;

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/**
 * An upload address: https, or http on this machine for the development store, which has no
 * certificate.
 */
export const UploadUrlSchema = z.url().refine((raw) => {
  const url = new URL(raw);
  return (
    url.protocol === 'https:' || (url.protocol === 'http:' && LOCAL_HOSTS.includes(url.hostname))
  );
});

export const FilePresignResponse = z
  .object({
    fileId: IdSchema,
    method: z.literal('PUT'),
    uploadUrl: UploadUrlSchema,
    /**
     * Headers the PUT must send exactly: they are bound into the signature, so the store refuses
     * another type, checksum or key. The length is bound as well; every HTTP client sends it itself.
     */
    headers: z.record(z.string(), z.string()),
    expiresAt: z.iso.datetime(),
  })
  .strict();
export type FilePresignResponse = z.infer<typeof FilePresignResponse>;

/** `POST /files/:id/complete`: the object landed; the server checks its size and SHA-256. */
export const FileCompleteParams = z.object({ id: IdSchema }).strict();

/** The purpose the upload began with, which names the permission the call needs. */
export const FileCompleteRequest = z.object({ purpose: FilePurposeSchema }).strict();
export type FileCompleteRequest = z.infer<typeof FileCompleteRequest>;

/**
 * `files.status` after the call (`scanning`); the record is usable when a later read shows
 * `ready`. The uploader's repeat of a complete already made answers the file's status as it stands.
 */
export const FileCompleteResponse = z
  .object({
    fileId: IdSchema,
    status: FileStatusSchema,
  })
  .strict();
export type FileCompleteResponse = z.infer<typeof FileCompleteResponse>;
