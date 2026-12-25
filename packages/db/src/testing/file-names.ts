import type { FilePurpose, TAKEN_FOR_A_RECORD_PURPOSES } from '@shakti/contracts';
import type postgres from 'postgres';
import { ENTITY_MATRIX_FIXTURE_PREFIX } from './entity-matrix-fixture';

/** The purposes of the files a person takes for a record (`TAKEN_FOR_A_RECORD_PURPOSES`). */
export type TakenPurpose = (typeof TAKEN_FOR_A_RECORD_PURPOSES)[number];

/**
 * Every column of the database that can name a file, with the purposes of the files it names. The
 * hourly files sweep drops a photo or signature no record names (`app.files_named()`), so a column
 * that is new here is thought about before it ships: `unnamed-files.test.ts` fails until it is
 * listed. A column of a purpose taken for a record needs the trigger `refuse_unused_file` too, and
 * one with no foreign key needs its own line in `app.files_named()`.
 */
export const FILE_COLUMNS: Readonly<Record<string, readonly FilePurpose[]>> = {
  'attendance_events.selfie_file_id': ['attendance_selfie'],
  'consents.evidence_file_id': ['consent_evidence'],
  'delivery_challans.cancelled_pdf_file_id': ['challan_pdf'],
  'delivery_challans.pdf_file_id': ['challan_pdf'],
  'discom_packs.file_id': ['discom_pack_pdf'],
  'dispatches.arrival_photo_file_id': ['arrival_photo'],
  'document_intakes.masked_file_id': ['customer_document'],
  'document_intakes.source_file_id': ['whatsapp_media'],
  'documents.file_id': ['customer_document'],
  'expense_lines.receipt_file_id': ['expense_receipt'],
  'identity_documents.masked_file_id': ['customer_document'],
  'import_jobs.file_id': ['import'],
  'knowledge_files.file_id': ['knowledge'],
  'privacy_requests.export_file_id': ['privacy_export'],
  'proformas.pdf_file_id': ['proforma_pdf'],
  'project_handovers.kit_file_id': ['handover_kit_pdf'],
  'project_signatures.file_id': ['signature'],
  'provider_calls.recording_file_id': ['call_recording'],
  'provider_calls.transcript_file_id': ['call_transcript'],
  'qc_inspections.photo_file_ids': ['qc_photo'],
  'quotes.pdf_file_id': ['quote_pdf'],
  'quotes.signed_file_id': ['signed_quote'],
  'salary_sheets.file_id': ['salary_sheet'],
  'survey_photos.file_id': ['survey_photo'],
  'vendor_quotes.file_id': ['vendor_quote'],
  'voice_sessions.audio_file_id': ['call_recording'],
  'voice_sessions.transcript_file_id': ['call_transcript'],
  'whatsapp_messages.file_id': ['whatsapp_media'],
};

/** Columns whose name says file and which name none that is stored, each with why. */
export const NOT_FILE_COLUMNS: Readonly<Record<string, string>> = {
  'documents.filed_by': 'a person',
  'documents.unfiled_by': 'a person',
  'knowledge_chunks.knowledge_file_id': 'a vault file’s record, which names its upload',
  'playbook_directives.source_file_id': 'a vault file’s record, which names its upload',
  'privacy_requests.export_requested_file_id': 'the id an export is to be stored under',
};

let made = 0;
/** An id the matrix fixture's removal takes with it. */
const nextId = () => `${ENTITY_MATRIX_FIXTURE_PREFIX}e${(made += 1).toString(16).padStart(3, '0')}`;

/**
 * A record of the company that names the file, copied from the entity matrix fixture's own (which
 * must stand, and whose removal takes this one), written as the table owner in `tx`.
 */
export async function recordNaming(
  tx: postgres.ISql,
  purpose: TakenPurpose,
  entityId: number,
  fileId: string,
): Promise<string> {
  const id = nextId();
  const [table, changes] = {
    attendance_selfie: ['attendance_events', { selfie_file_id: fileId }],
    expense_receipt: ['expense_lines', { receipt_file_id: fileId }],
    survey_photo: ['survey_photos', { file_id: fileId }],
    signature: ['project_signatures', { file_id: fileId }],
    // A check sent back: its step can have another.
    qc_photo: [
      'qc_inspections',
      {
        photo_file_ids: [fileId],
        state: 'rejected',
        reject_reason: 'sent back',
        decided_at: '2098-01-01T00:00:00Z',
        decided_by: `${ENTITY_MATRIX_FIXTURE_PREFIX}0001`,
      },
    ],
    arrival_photo: [
      'dispatches',
      {
        arrival_photo_file_id: fileId,
        dispatch_no: 90000 + made,
        state: 'delivered',
        consignment_value: 0,
        departed_at: '2098-01-01T00:00:00Z',
        delivered_at: '2098-01-02T00:00:00Z',
      },
    ],
  }[purpose] as [string, Record<string, unknown>];
  await tx.unsafe(
    `insert into ${table}
       select (jsonb_populate_record(x, $1::text::jsonb)).*
         from ${table} x
        where x.entity_id = $2 and x.id::text like '${ENTITY_MATRIX_FIXTURE_PREFIX}%'
        order by x.id limit 1`,
    [JSON.stringify({ id, ...changes }), entityId],
  );
  return id;
}
