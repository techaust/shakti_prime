import {
  IMPORT_LIMITS,
  MAX_AUDIO_UPLOAD_BYTES,
  MAX_UPLOAD_BYTES,
  MAX_WHATSAPP_RECORDING_BYTES,
  WHATSAPP_RECORDING_TYPES,
  type FilePurpose,
  type StoredContentType,
  type UploadContentType,
} from '@shakti/contracts';

/**
 * What an upload of a purpose may be: its types and its largest size, and a larger size for the
 * types that have one (a vault recording, a customer's voice note or video).
 */
export interface UploadLimit {
  contentTypes: readonly StoredContentType[];
  maxBytes: number;
  maxBytesOf?: Readonly<Partial<Record<StoredContentType, number>>>;
}

const IMAGES: readonly UploadContentType[] = ['image/jpeg', 'image/png', 'image/webp'];
const IMAGES_AND_PDF: readonly UploadContentType[] = [...IMAGES, 'application/pdf'];
const SHEETS: readonly UploadContentType[] = [
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];
const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const WORKBOOK = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/**
 * A vault file: a photo, a PDF, a Word document, an Excel workbook (BLUEPRINT §9.1) or a recording
 * as a WAV (K3; MP3, M4A and OGG would need a decoder the BOS does not have).
 */
const VAULT: readonly UploadContentType[] = [...IMAGES_AND_PDF, WORD, WORKBOOK, 'audio/wav'];
const MB = 1024 * 1024;

/**
 * Limits per purpose (docs/07-security.md §8), checked by `files.upload.begin` and by the uploader
 * before any byte is sent. A logo and a letterhead are images, because documents print them as
 * pictures; a quote's PDF is a PDF; a signed quote, consent evidence or vault file may be a photo
 * or a scan, and a vault file a Word document or an Excel workbook as well; an import file is a
 * CSV or an Excel workbook within the import's own limit. A vault recording may be 25 MB, every
 * other vault file 15 MB.
 */
export const UPLOAD_LIMITS: Readonly<Partial<Record<FilePurpose, UploadLimit>>> = {
  quote_pdf: { contentTypes: ['application/pdf'], maxBytes: 10 * MB },
  signed_quote: { contentTypes: IMAGES_AND_PDF, maxBytes: MAX_UPLOAD_BYTES },
  entity_logo: { contentTypes: IMAGES, maxBytes: 2 * MB },
  letterhead: { contentTypes: IMAGES, maxBytes: 5 * MB },
  print_proof: { contentTypes: ['application/pdf'], maxBytes: 10 * MB },
  knowledge: {
    contentTypes: VAULT,
    maxBytes: MAX_UPLOAD_BYTES,
    maxBytesOf: { 'audio/wav': MAX_AUDIO_UPLOAD_BYTES },
  },
  consent_evidence: { contentTypes: IMAGES_AND_PDF, maxBytes: MAX_UPLOAD_BYTES },
  // Never uploaded: what the platform keeps of a customer's WhatsApp message (a sticker is a WebP).
  whatsapp_media: {
    contentTypes: [...IMAGES_AND_PDF, ...WHATSAPP_RECORDING_TYPES],
    maxBytes: MAX_UPLOAD_BYTES,
    maxBytesOf: Object.fromEntries(
      WHATSAPP_RECORDING_TYPES.map((type) => [type, MAX_WHATSAPP_RECORDING_BYTES]),
    ),
  },
  import: { contentTypes: SHEETS, maxBytes: IMPORT_LIMITS.maxFileBytes },
  // U1: a supplier's quote, as a PDF or a photo of the paper.
  vendor_quote: { contentTypes: IMAGES_AND_PDF, maxBytes: MAX_UPLOAD_BYTES },
  // J3: a customer's document, as a photo or a scan; masked before it is kept.
  customer_document: { contentTypes: IMAGES_AND_PDF, maxBytes: MAX_UPLOAD_BYTES },
  // Q1: a sheet of up to 500 labels (about 1.3 MB at 50 × 25 mm).
  label_sheet: { contentTypes: ['application/pdf'], maxBytes: 10 * MB },
  package_label_sheet: { contentTypes: ['application/pdf'], maxBytes: 10 * MB },
  // J6: a quality check's photo, as a phone takes it.
  qc_photo: { contentTypes: IMAGES, maxBytes: MAX_UPLOAD_BYTES },
  // U2: a purchase order of up to 200 lines on the letterhead (well under 2 MB).
  purchase_order_pdf: { contentTypes: ['application/pdf'], maxBytes: 10 * MB },
  // FN1: a proforma's PDF, as the render worker prints it.
  proforma_pdf: { contentTypes: ['application/pdf'], maxBytes: 10 * MB },
  // HP1: a role's one-page guide.
  role_guide: { contentTypes: ['application/pdf'], maxBytes: 10 * MB },
  // F4: a check-in's selfie is a photo; a receipt a photo or a PDF the shop sent. The app takes
  // them as the camera gives them until F5 compresses them on the phone.
  attendance_selfie: { contentTypes: IMAGES, maxBytes: MAX_UPLOAD_BYTES },
  expense_receipt: { contentTypes: IMAGES_AND_PDF, maxBytes: MAX_UPLOAD_BYTES },
  // D2: a phone's photo of the material at the site, and a challan as the render worker prints it.
  arrival_photo: { contentTypes: IMAGES, maxBytes: MAX_UPLOAD_BYTES },
  challan_pdf: { contentTypes: ['application/pdf'], maxBytes: 10 * MB },
  // J11: a handover kit as the render worker prints it, its certificates' pages drawn as pictures.
  handover_kit_pdf: { contentTypes: ['application/pdf'], maxBytes: 15 * MB },
  // F3: a survey's photo as a phone takes it; the customer's signature as the app draws it, a
  // greyscale PNG well under 1 MB.
  survey_photo: { contentTypes: IMAGES, maxBytes: MAX_UPLOAD_BYTES },
  signature: { contentTypes: ['image/png'], maxBytes: MB },
  // J10: a DISCOM pack of four parts as the render worker prints it.
  discom_pack_pdf: { contentTypes: ['application/pdf'], maxBytes: 10 * MB },
};

/** Why an upload is refused before it starts; each has a sentence in the message catalogue. */
export type UploadLimitProblem = 'file_type_not_allowed' | 'file_too_large';

/** The problem with an upload of this type and size, or undefined when it fits its purpose. */
export function uploadLimitProblem(
  purpose: FilePurpose,
  contentType: string,
  size: number,
): UploadLimitProblem | undefined {
  const limit = UPLOAD_LIMITS[purpose];
  if (limit === undefined || !(limit.contentTypes as readonly string[]).includes(contentType)) {
    return 'file_type_not_allowed';
  }
  return size > uploadMaxBytes(limit, contentType as StoredContentType)
    ? 'file_too_large'
    : undefined;
}

/** The largest upload of a type within a purpose's limit. */
export function uploadMaxBytes(limit: UploadLimit, contentType: StoredContentType): number {
  return limit.maxBytesOf?.[contentType] ?? limit.maxBytes;
}

/** The file name extension the store's key carries for a type. */
export const EXTENSIONS: Readonly<Record<StoredContentType, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
  'text/csv': 'csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'audio/wav': 'wav',
  'audio/aac': 'aac',
  'audio/amr': 'amr',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/ogg': 'ogg',
  'video/mp4': 'mp4',
  'video/3gpp': '3gp',
};

/** Where an upload's bytes go: `<company>/<purpose>/<file id>.<extension>`. */
export function uploadKey(
  entityId: number,
  purpose: FilePurpose,
  fileId: string,
  contentType: StoredContentType,
): string {
  return `${String(entityId)}/${purpose}/${fileId}.${EXTENSIONS[contentType]}`;
}
