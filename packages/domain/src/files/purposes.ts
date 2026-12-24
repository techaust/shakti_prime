import { FILE_PURPOSES, type FilePurpose, type PermissionKey, type Scope } from '@shakti/contracts';
import type { PermissionByInput, Requirement } from '../command/define-command';

/**
 * Who may upload and read a file of each purpose (docs/07-security.md §8). The database holds the
 * same mapping in `app.file_purpose_grant()`, which the `files` policies read; a test on real
 * Postgres compares the two, so they cannot drift apart.
 *
 * `write` is the permission, at its narrowest scope, that may upload the file; null when no request
 * may (the field photos wait for their modules); one marked `peopleOnly` refuses an agent whatever
 * it holds. `read` is the permission that reads it: a holder
 * at entity scope reads every such file of the company, a narrower holder the files they uploaded;
 * `company` lets every principal of the company read it (a logo and a letterhead print on every
 * document); `vault` reads it with its Knowledge Vault file, by that file's sensitivity, and its
 * uploader while they hold `knowledge.vault.write` (the policy `files_knowledge_read`), so the
 * general rule of `app.file_purpose_grant()` names nothing for it; `thread` reads it with the
 * WhatsApp message it came on, under its thread's rule (`files_whatsapp_read`); `call` reads it with
 * the provider call it is the transcript of, under its lead's rule (`files_call_transcript_read`);
 * `document` reads it with the customer document that names it, under the documents' rule (a
 * sensitive one only with `documents.sensitive.read`), and its uploader until it is filed
 * (`files_customer_document_read`); `pack` reads it with the DISCOM pack that names it, under the
 * pack's rule, the project's (`files_discom_pack_read`, J10); `privacy_request` reads it with
 * `privacy.read` for the company while the request it answers keeps it and it has not expired
 * (`files_privacy_export_read`); `handover` reads it with the project handover that names it as its
 * kit, under the handover's rule (`files_handover_kit_read`, J11); null hides it from every request.
 */
export interface FilePurposeRule {
  write: Requirement | null;
  read:
    | PermissionKey
    | 'company'
    | 'vault'
    | 'thread'
    | 'call'
    | 'document'
    | 'pack'
    | 'privacy_request'
    | 'handover'
    | null;
}

const needs = (permission: PermissionKey, minScope: Scope): Requirement => ({
  permission,
  minScope,
});

export const FILE_PURPOSE_RULES: Readonly<Record<FilePurpose, FilePurposeRule>> = {
  job_photo: { write: null, read: null },
  // F3: a survey's photo and the customer's signature at handover, taken by whoever writes the
  // project (the engineer on it at `own` scope) and read with the project; a signature never by an
  // agent or a voice session (`files_signature_people`) (docs/03-roadmap-appendix/phase4.md §8.4).
  survey_photo: {
    write: { ...needs('projects.write', 'own'), peopleOnly: true },
    read: 'projects.read',
  },
  receipt: { write: null, read: null },
  signature: {
    write: { ...needs('projects.write', 'own'), peopleOnly: true },
    read: 'projects.read',
  },
  selfie: { write: null, read: null },
  // J3: a customer's document, uploaded for a customer the uploader may file documents for, masked
  // before it is kept, and read with its document (docs/03-roadmap-appendix/phase4.md §6.3).
  customer_document: { write: needs('documents.write', 'own'), read: 'document' },
  import: { write: needs('imports.write', 'entity'), read: 'imports.write' },
  // Only the render worker stores a quote's PDF; a signed copy comes from whoever accepts quotes.
  quote_pdf: { write: needs('files.process', 'entity'), read: 'crm.lead.read' },
  signed_quote: { write: needs('sales.quote.send', 'own'), read: 'crm.lead.read' },
  entity_logo: { write: needs('admin.entities.write', 'all'), read: 'company' },
  letterhead: { write: needs('admin.entities.write', 'all'), read: 'company' },
  // A company's proof page prints its bank account: rendered by the worker, read by an Executive.
  print_proof: { write: needs('files.process', 'entity'), read: 'admin.entities.write' },
  // A vault file is added by an Executive or GM and read by its sensitivity (docs/03-roadmap-appendix/phase1.md §8.4).
  knowledge: { write: needs('knowledge.vault.write', 'all'), read: 'vault' },
  consent_evidence: { write: needs('crm.account.write', 'own'), read: 'crm.account.write' },
  // A call's recording is stored by the platform (`app.attach_call_recording()`) and heard only
  // through `calls.recording.play`, which checks `calls.recording.listen` and audits each listen;
  // no request uploads or opens it as a file.
  call_recording: { write: null, read: null },
  // A file a customer sent on WhatsApp: stored by the platform alone, read with its thread.
  whatsapp_media: { write: null, read: 'thread' },
  // A recorded call's transcript, masked before it is stored by the platform: read with the call,
  // so whoever reads the lead reads it (docs/03-roadmap-appendix/phase2.md §7.3).
  call_transcript: { write: null, read: 'call' },
  // U1: a supplier's quote document shows the rate, so it is uploaded and read only with
  // procurement.rate.read; procurement.quote.record also asks for procurement.po.write.
  vendor_quote: {
    write: needs('procurement.rate.read', 'entity'),
    read: 'procurement.rate.read',
  },
  // Q1: a sheet of QR labels, printed by the render worker and opened by whoever handles stock.
  label_sheet: { write: needs('files.process', 'entity'), read: 'inventory.stock.move' },
  // The labels of a dispatch's packages: the same rights; the hourly files sweep deletes the file
  // 30 days after it was printed (`files.package_label.expire`).
  package_label_sheet: { write: needs('files.process', 'entity'), read: 'inventory.stock.move' },
  // J6: a quality check's photo, taken by whoever writes the project (the engineer on it at `own`
  // scope) and read with the project's QC tab (docs/03-roadmap-appendix/phase4.md §7.3).
  qc_photo: {
    write: { ...needs('projects.write', 'own'), peopleOnly: true },
    read: 'projects.read',
  },
  // U2: a purchase order's PDF prints its rates, so it is stored by the render worker alone and
  // read only with procurement.rate.read, as a supplier's quote document is.
  purchase_order_pdf: {
    write: needs('files.process', 'entity'),
    read: 'procurement.rate.read',
  },
  // FN1: a proforma's PDF prints the company's bank account and UPI ID: rendered by the worker,
  // read with finance.read (a holder for the company reads every one; a narrower holder reads it
  // with the proforma, `files_proforma_pdf_read`).
  proforma_pdf: { write: needs('files.process', 'entity'), read: 'finance.read' },
  // HP1: a role's one-page guide, printed by the render worker; it holds only the guide's words,
  // so anyone of the company reads it.
  role_guide: { write: needs('files.process', 'entity'), read: 'company' },
  // DP1: a person's export is stored by the worker alone (as `files.process`, recording it with
  // `privacy.export.record`), never uploaded, and read with its request until it expires.
  privacy_export: { write: null, read: 'privacy_request' },
  // F4: a check-in's selfie, uploaded and read by the person who took it (nobody holds the grant
  // wider than their own), and by HR through `files_attendance_selfie_hr_read`; kept 90 days.
  attendance_selfie: {
    write: needs('hr.attendance.record', 'own'),
    read: 'hr.attendance.record',
  },
  // F4: an expense line's receipt, uploaded and read by the person who claims.
  expense_receipt: {
    write: needs('finance.expense.submit', 'own'),
    read: 'finance.expense.submit',
  },
  // D2: the photo of a dispatch's material at the site, uploaded by whoever records its arrival
  // (question 7 (a)), and the delivery challan's PDF, stored by the render worker; both read with
  // the stock.
  // F3: whoever records an arrival takes the photo, the Field Engineer for their own jobs
  // (`inventory.dispatch.arrive`, which every holder of inventory.dispatch.write holds for the
  // company).
  arrival_photo: {
    write: needs('inventory.dispatch.arrive', 'own'),
    read: 'inventory.stock.read',
  },
  challan_pdf: { write: needs('files.process', 'entity'), read: 'inventory.stock.read' },
  // J10: a PM Surya Ghar gate's DISCOM pack, stored by the render worker alone and read with its
  // pack, by the project's readers (docs/03-roadmap-appendix/phase4.md §8.3).
  discom_pack_pdf: { write: needs('files.process', 'entity'), read: 'pack' },
  // J11: a project's handover kit, stored by the render worker and read only with its handover, by
  // whoever reads the project (docs/03-roadmap-appendix/phase4.md §9.1).
  handover_kit_pdf: { write: needs('files.process', 'entity'), read: 'handover' },
  // HR4: a company's month of salary inputs for the CA: made by the BOS and recorded through
  // app.salary_sheet_attach_file() alone (no request uploads it), read only with hr.export
  // (docs/03-roadmap-appendix/phase5.md §9.1).
  salary_sheet: { write: null, read: 'hr.export' },
};

/** The answer `app.file_purpose_grant(purpose, access)` gives, in its own shape. */
export function filePurposeGrant(purpose: FilePurpose, access: 'write' | 'read'): string | null {
  const rule = FILE_PURPOSE_RULES[purpose];
  if (access === 'read') {
    return rule.read === 'vault' ||
      rule.read === 'thread' ||
      rule.read === 'call' ||
      rule.read === 'document' ||
      rule.read === 'pack' ||
      rule.read === 'privacy_request' ||
      rule.read === 'handover'
      ? null
      : rule.read;
  }
  return rule.write === null ? null : `${rule.write.permission}:${rule.write.minScope}`;
}

/** The purposes a person may upload through the upload flow, an import file among them. */
export const UPLOADABLE_PURPOSES: readonly FilePurpose[] = FILE_PURPOSES.filter(
  (p) => FILE_PURPOSE_RULES[p].write !== null,
);

/**
 * The upload commands' permission: the one the purpose names. Every key a purpose can name is
 * listed, so the agent refusal sweep covers the commands.
 */
export const uploadPermission: PermissionByInput<{ purpose: FilePurpose }> = {
  keys: [
    ...new Set(
      Object.values(FILE_PURPOSE_RULES).flatMap((r) => (r.write ? [r.write.permission] : [])),
    ),
  ],
  of: ({ purpose }) => FILE_PURPOSE_RULES[purpose].write,
};
