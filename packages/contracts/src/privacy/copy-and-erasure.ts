import type { PrivacyExportSection } from './index';

/**
 * The person's copy held against their erasure: for each column an erasure takes something from, in
 * a table the register lists in the copy (`PRIVACY_COVERAGE`), where the copy holds the same value,
 * or why it does not. A table the register leaves out of the copy whole says why there, and has no
 * line here.
 *
 * `packages/domain/tests/commands/copy-and-erasure.test.ts` erases a person in the database and
 * reads what is gone: a column with no line here fails, and so does a value its part of the copy
 * does not hold. Ids and times say nothing of anybody and are left out of the comparison.
 */
export const PRIVACY_TAKEN: Readonly<
  Record<string, { readonly part: `${PrivacyExportSection}.${string}` } | { readonly why: string }>
> = {
  'accounts.gstin': { part: 'customers.gstin' },
  'accounts.name': { part: 'customers.name' },
  'activities.body': { part: 'timeline.note' },
  'activities.type': { part: 'timeline.type' },
  'contact_phones.e164': { part: 'phones.phone' },
  'contacts.email': { part: 'people.email' },
  'contacts.name': { part: 'people.name' },
  'customer_sites.address': { part: 'sites.address' },
  'customer_sites.lat': { part: 'sites.latitude' },
  'customer_sites.lng': { part: 'sites.longitude' },
  'customer_sites.pin': { part: 'sites.pin' },
  'customer_sites.village': { part: 'sites.village' },
  'document_intakes.confidence': {
    why: 'how sure the sorting of a paper was: the copy names the paper',
  },
  'document_intakes.review_reason': {
    why: 'why staff looked at a paper: the copy says that it came',
  },
  'document_intakes.state': {
    why: 'a step of our work on a paper: the copy says received, filed or not used',
  },
  'document_intakes.suggested_kind': { part: 'documents.kind' },
  'documents.filed_by_kind': {
    why: 'whether a person or an assistant filed the paper: our own work',
  },
  'documents.kind': { part: 'documents.kind' },
  'files.name': {
    why: 'the name we keep a file under: a photo or voice note sent on WhatsApp is in the copy itself, a paper is named by its kind, and a recorded call by its day and length',
  },
  'identity_documents.kind': { part: 'documents.kind' },
  'identity_documents.last4': { part: 'documents.lastFour' },
  'lead_qualifications.discom_consumer_no': { part: 'qualifications.consumerNo' },
  'lead_qualifications.monthly_bill_rupees': { part: 'qualifications.monthlyBill' },
  'opportunities.campaign_json': {
    why: 'the codes of the advertisement an enquiry came by: the copy names its source',
  },
  'privacy_request_items.said': { why: 'a mark of the case, made of ids: nothing the person said' },
  'sizings.inputs_json': { part: 'sizings.inputs' },
  'tasks.title': { part: 'tasks.title' },
  'visit_offers.position': { why: 'the order the times were offered in: the copy holds the times' },
  'whatsapp_messages.body_masked': { part: 'messages.text' },
  'whatsapp_messages.button_payload': {
    why: 'the code behind a button they pressed: the words on it are in the copy',
  },
  'whatsapp_messages.media_summary': {
    why: 'what is left written of a file removed before: its kind, size and name',
  },
  'whatsapp_messages.provider_message_id': {
    why: 'WhatsApp’s own id of a message, made with the number, which is in the copy',
  },
  'whatsapp_messages.template_params': { part: 'messages.templateValues' },
  'whatsapp_threads.wa_id': { part: 'phones.phone' },
};
