import type {
  DocumentIntakeState,
  DocumentRequestSendOutcome,
  DocumentReviewReason,
} from '@shakti/contracts';

// J7 document collection on WhatsApp: the contract values the browser reads, copied here, in a file
// of their own beside J3's (document-values.ts), so only the screens that name them carry them.
// `contract-values.test.ts` keeps each equal to the contracts.

/** Where a document a customer sent on WhatsApp stands (`document_filing`). */
export const DOCUMENT_INTAKE_STATES = [
  'pending',
  'scanning',
  'masked',
  'ready',
  'rejected',
] as const satisfies readonly DocumentIntakeState[];

/** Why a document waits for a person. */
export const DOCUMENT_REVIEW_REASONS = [
  'trial',
  'sender_not_customer',
  'not_sure',
  'low_confidence',
  'kind_not_requested',
  'identity_paper',
] as const satisfies readonly DocumentReviewReason[];

/** What came of sending an ask for documents on WhatsApp. */
export const DOCUMENT_REQUEST_SEND_OUTCOMES = [
  'queued',
  'no_template',
  'template_not_approved',
  'no_chat',
  'opted_out',
  'no_consent',
] as const satisfies readonly DocumentRequestSendOutcome[];
