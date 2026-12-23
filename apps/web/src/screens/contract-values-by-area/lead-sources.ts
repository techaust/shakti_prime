import type {
  IngestAssignee,
  IngestChannel,
  IngestFieldTarget,
  IngestSourceProvider,
  LeadQualificationFact,
  WebhookProvider,
} from '@shakti/contracts';

// Lead sources and incoming messages: the contract values browser code reads (see `contract-values.ts`).

/** The channels a lead may arrive by from an integration (`INGEST_CHANNELS`). */
export const INGEST_CHANNELS = [
  'meta_ads',
  'google_ads',
  'website',
  'whatsapp',
  'ivr',
  'missed_call',
] as const satisfies readonly IngestChannel[];

/** What a lead from an integration did (`INGEST_OUTCOMES`). */
export const INGEST_OUTCOMES = ['created', 'attached'] as const;

/** Who a lead from an integration went to (`INGEST_ASSIGNEES`). */
export const INGEST_ASSIGNEES = [
  'caller',
  'team_lead',
  'customer_owner',
  'lead_owner',
  'unassigned',
] as const satisfies readonly IngestAssignee[];

/** The kinds of connected lead source (`INGEST_SOURCE_PROVIDERS`). */
export const INGEST_SOURCE_PROVIDERS = [
  'meta_leadgen',
  'google_leadform',
  'website',
] as const satisfies readonly IngestSourceProvider[];

/** What a form's question may fill on a lead (`INGEST_FIELD_TARGETS`). */
export const INGEST_FIELD_TARGETS = [
  'fullName',
  'firstName',
  'lastName',
  'phone',
  'pin',
  'village',
  'message',
  'pumpDepthFt',
  'requiredHp',
  'monthlyBillRupees',
  'roofAreaSqFt',
  'sanctionedLoadKw',
  'discomConsumerNo',
] as const satisfies readonly IngestFieldTarget[];

/** The qualification facts, in the order the card shows them (`LEAD_QUALIFICATION_FACTS`). */
export const LEAD_QUALIFICATION_FACTS = [
  'pumpDepthFt',
  'requiredHp',
  'monthlyBillRupees',
  'roofAreaSqFt',
  'sanctionedLoadKw',
  'discomConsumerNo',
] as const satisfies readonly LeadQualificationFact[];

/** The systems whose messages land in `webhook_inbox` (phase 2 design §5.1). */
export const WEBHOOK_PROVIDERS = [
  'meta_whatsapp',
  'meta_leadgen',
  'google_leadform',
  'exotel_status',
  'exotel_incoming',
  'livekit',
] as const satisfies readonly WebhookProvider[];
