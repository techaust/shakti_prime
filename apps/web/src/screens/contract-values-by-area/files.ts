import type {
  FilePurpose,
  FileRejectReason,
  FileSanitising,
  FileScanVerdictInput,
  FileStatus,
  PdfDocumentType,
  UploadContentType,
} from '@shakti/contracts';

// Files and printed documents: the contract values browser code reads (see `contract-values.ts`).

/** `files.status`. */
export const FILE_STATUSES = [
  'pending',
  'scanning',
  'scanned',
  'not_scanned',
  'masked',
  'ready',
  'rejected',
] as const satisfies readonly FileStatus[];

/** What a stored file is for. */
export const FILE_PURPOSES = [
  'job_photo',
  'survey_photo',
  'qc_photo',
  'receipt',
  'signature',
  'selfie',
  'customer_document',
  'import',
  'quote_pdf',
  'signed_quote',
  'entity_logo',
  'letterhead',
  'print_proof',
  'knowledge',
  'consent_evidence',
  'call_recording',
  'whatsapp_media',
  'call_transcript',
  // U1 vendors and supplier quotes.
  'vendor_quote',
  // Q1 labels.
  'label_sheet',
  'package_label_sheet',
  // U2 purchase orders.
  'purchase_order_pdf',
  // FN1: a proforma's PDF.
  'proforma_pdf',
  // HP1: a role's one-page guide.
  'role_guide',
  // DP1: a person's export.
  'privacy_export',
  // F4: a check-in's selfie and an expense line's receipt.
  'attendance_selfie',
  'expense_receipt',
  // D2: a dispatch's arrival photo and its challan's PDF.
  'arrival_photo',
  'challan_pdf',
  // J11: a project's handover kit.
  'handover_kit_pdf',
  // J10: a gate's DISCOM pack.
  'discom_pack_pdf',
  // HR4: a month's salary sheet for the CA.
  'salary_sheet',
] as const satisfies readonly FilePurpose[];

/** The types an upload may be, each with its short name under `files.types`. */
export const UPLOAD_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'audio/wav',
] as const satisfies readonly UploadContentType[];

/** Why the checks refused a file; each has a sentence under `errors`. */
export const FILE_REJECT_REASONS = [
  'file_infected',
  'file_scan_failed',
  'file_not_scanned',
  'file_unreadable',
  'file_image_too_large',
  'file_pdf_active_content',
  'file_pdf_too_many_pages',
  'file_mask_failed',
  'file_pdf_page_too_dense',
  'file_masking_unavailable',
  'file_upload_abandoned',
  'file_replaced',
  'file_unused',
  'file_audio_too_long',
] as const satisfies readonly FileRejectReason[];

/** What the malware scan said, and what the checks did to the bytes. */
export const FILE_SCAN_VERDICTS = [
  'no_threats_found',
  'not_scanned',
] as const satisfies readonly FileScanVerdictInput[];

/** The documents the render worker prints, each with its name under `activity.values`. */
export const PDF_DOCUMENT_TYPES = [
  'quote',
  'proforma',
  'delivery_challan',
  'handover_kit',
  'company_letterhead_proof',
  // U2 purchase orders.
  'purchase_order',
  // HP1: a role's one-page guide.
  'role_guide',
  // J10: a gate's DISCOM pack.
  'discom_pack',
] as const satisfies readonly PdfDocumentType[];

export const FILE_SANITISING = [
  're_encoded',
  'pdf_checked',
  'masked',
  'sheet_checked',
  'document_checked',
  'audio_checked',
  'recording_checked',
] as const satisfies readonly FileSanitising[];
